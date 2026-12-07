package io.quarkusdroneshop.web.infrastructure;

import io.quarkus.runtime.annotations.RegisterForReflection;
import io.quarkusdroneshop.domain.valueobjects.OrderResult;
import io.quarkusdroneshop.domain.valueobjects.Qdca10Result;
import io.quarkusdroneshop.domain.valueobjects.Qdca10proResult;
import io.quarkusdroneshop.domain.valueobjects.OrderUp;
import io.quarkusdroneshop.domain.valueobjects.RewardEvent;
import io.quarkusdroneshop.web.domain.commands.PlaceOrderCommand;
import io.quarkusdroneshop.web.domain.RewardRules;
import io.quarkusdroneshop.web.domain.commands.WebOrderCommand;
import io.quarkusdroneshop.domain.OrderLineItem;
import org.eclipse.microprofile.reactive.messaging.Channel;
import org.eclipse.microprofile.reactive.messaging.Emitter;
import org.eclipse.microprofile.reactive.messaging.Message;
import io.smallrye.reactive.messaging.kafka.KafkaRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.eclipse.microprofile.config.inject.ConfigProperty;

import static io.quarkusdroneshop.web.infrastructure.JsonUtil.toJson;

@RegisterForReflection
@ApplicationScoped
public class OrderService {

    Logger logger = LoggerFactory.getLogger(OrderService.class);

    @Inject
    @Channel("orders-up")
    Emitter<String> ordersOutEmitter;

    /** Kafka への送信 ACK を待つ上限 (秒)。超えたら注文失敗として扱い、画面に通知する。 */
    @ConfigProperty(name = "droneshop.order.send-timeout-seconds", defaultValue = "10")
    long sendTimeoutSeconds;

    public CompletableFuture<OrderResult> placeOrder(final PlaceOrderCommand placeOrderCommand) {

        logger.debug("PlaceOrderCommandReceived: {}", placeOrderCommand);

        List<OrderLineItem> allItems = Stream.concat(
            placeOrderCommand.getqdca10Items().orElse(List.of()).stream(),
            placeOrderCommand.getqdca10proItems().orElse(List.of()).stream()
        ).collect(Collectors.toList());

        if (allItems.isEmpty()) {
            return CompletableFuture.failedFuture(new IllegalArgumentException("No order items found"));
        }

        String orderId = placeOrderCommand.getId();
        String customerName = placeOrderCommand.getRewardsId().orElse("guest");

        OrderUp orderUp = null;
        BigDecimal totalPrice = BigDecimal.ZERO;
        int totalQuantity = 0;

        long now = Instant.now().toEpochMilli();

        for (int i = 0; i < allItems.size(); i++) {
            OrderLineItem item = allItems.get(i);
            String lineItemId = "lineitem-" + now + "-" + i;

            orderUp = new OrderUp(
                orderId,
                lineItemId,
                item.getName(),
                customerName,
                now + i  // ユニークなタイムスタンプ（省略可）
            );

            totalPrice = totalPrice.add(item.getPrice());
            totalQuantity++;
        }

        // WebOrderCommandをKafkaに送信（元の全体情報）
        WebOrderCommand webOrderCommand = new WebOrderCommand(placeOrderCommand);       

        // Kafka への送信結果 (ACK/NACK) を待ち、失敗・タイムアウトを呼び出し元に伝える
        CompletableFuture<Void> sent = new CompletableFuture<>();
        Message<String> msg = Message.of(toJson(webOrderCommand),
            () -> { sent.complete(null); return CompletableFuture.completedFuture(null); },
            failure -> { sent.completeExceptionally(failure); return CompletableFuture.completedFuture(null); });
        ordersOutEmitter.send(msg);

        // RewardEvent（合計数量が5以上なら発行）
        RewardEvent rewardEvent = null;
        if (totalQuantity >= RewardRules.MIN_ITEMS) {
            BigDecimal rewardPoints = totalPrice
                .multiply(RewardRules.RATE); // 15%還元
            rewardEvent = new RewardEvent(customerName, orderId, rewardPoints);

            if (orderUp != null) {
                orderUp.setRewardPoints(rewardPoints);
            }
        }

        final OrderUp finalOrderUp = orderUp;
        final RewardEvent finalReward = rewardEvent;
        // 結果を返す（pro 判定）
        if (customerName.startsWith("pro")) {
            return sent.orTimeout(sendTimeoutSeconds, TimeUnit.SECONDS)
                .thenApply(v -> (OrderResult) new Qdca10proResult(finalOrderUp, finalReward, false));
        } else {
            return sent.orTimeout(sendTimeoutSeconds, TimeUnit.SECONDS)
                .thenApply(v -> (OrderResult) new Qdca10Result(finalOrderUp, finalReward, false));
        }
    }
}
