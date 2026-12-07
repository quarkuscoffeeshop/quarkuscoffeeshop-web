package io.quarkusdroneshop.web.infrastructure;

import io.quarkus.qute.Template;
import io.quarkus.runtime.annotations.RegisterForReflection;
import io.quarkusdroneshop.web.domain.commands.PlaceOrderCommand;
import io.quarkusdroneshop.domain.Reward;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.QueryParam;
import java.util.List;
import java.util.Map;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import io.quarkusdroneshop.web.domain.Customer360;
import io.quarkusdroneshop.web.domain.RewardRules;
import io.quarkusdroneshop.web.domain.RewardSummary;

import java.util.HashMap;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.TimeoutException;

@RegisterForReflection
@Path("/")
public class RestResource {

    Logger logger = LoggerFactory.getLogger(RestResource.class);

    @ConfigProperty(name = "streamUrl")
    String streamUrl;

    @ConfigProperty(name = "loyaltyStreamUrl")
    String loyaltyStreamUrl;

    @ConfigProperty(name = "storeId")
    String storeId;

    /** リワードサービスが追加されるまでは false (画面・API ともに非表示)。 */
    @ConfigProperty(name = "droneshop.rewards.enabled", defaultValue = "false")
    boolean rewardsEnabled;

    @ConfigProperty(name = "rewardUrl")
    String rewardUrl;

    @Inject
    OrderService orderService;

    @Inject
    Customer360HistoryStore customer360HistoryStore;

    @Inject
    Reward reward;

    @Inject
    RewardLedgerStore rewardLedgerStore;

    @Inject
    Template shopTemplate;

    @Inject
    Template rewardsTemplate;

    @GET
    @Produces(MediaType.TEXT_HTML)
    public String getIndex() {
        return shopTemplate
                .data("streamUrl", streamUrl)
                .data("loyaltyStreamUrl", loyaltyStreamUrl)
                .data("rewardUrl", rewardUrl)
                .data("storeId", storeId)
                .data("rewardsEnabled", rewardsEnabled)
                .data("reward", reward)
                .render();
    }

    @POST
    @Path("/order")
    @Produces(MediaType.APPLICATION_JSON)
    public CompletionStage<Response> orderIn(final PlaceOrderCommand placeOrderCommand) {

        if (placeOrderCommand == null) {
            return CompletableFuture.completedFuture(error(Response.Status.BAD_REQUEST,
                    "INVALID_ORDER", "注文内容を読み取れませんでした。"));
        }
        logger.debug("order received: {}", placeOrderCommand);

        return orderService.placeOrder(placeOrderCommand)
            .thenApply(result -> {
                Map<String, Object> responseBody = new HashMap<>();
                responseBody.put("order", result.getOrderUp());

                if (result.getRewardEvent() != null) {
                    responseBody.put("reward", result.getRewardEvent());
                }

                return Response.accepted().entity(responseBody).build();
            })
            .exceptionally(ex -> {
                Throwable cause = (ex instanceof CompletionException && ex.getCause() != null) ? ex.getCause() : ex;
                logger.error("Order failed", cause);
                if (cause instanceof IllegalArgumentException) {
                    return error(Response.Status.BAD_REQUEST, "INVALID_ORDER",
                            "注文内容に不備があります。商品を追加してからもう一度お試しください。");
                }
                if (cause instanceof TimeoutException) {
                    return error(Response.Status.GATEWAY_TIMEOUT, "ORDER_TIMEOUT",
                            "注文の送信がタイムアウトしました。時間をおいて再度お試しください。");
                }
                return error(Response.Status.INTERNAL_SERVER_ERROR, "ORDER_FAILED",
                        "注文を処理できませんでした。時間をおいて再度お試しください。");
            });
    }

    private static Response error(Response.Status status, String code, String message) {
        Map<String, Object> body = new HashMap<>();
        body.put("code", code);
        body.put("message", message);
        return Response.status(status).type(MediaType.APPLICATION_JSON).entity(body).build();
    }

    @GET
    @Path("/rewards")
    @Produces(MediaType.TEXT_HTML)
    public String getRewardsPage() {
        if (!rewardsEnabled) {
            throw new jakarta.ws.rs.NotFoundException();
        }
        return rewardsTemplate
                .data("streamUrl", streamUrl)
                .data("loyaltyStreamUrl", loyaltyStreamUrl)
                .data("rewardUrl", rewardUrl)
                .data("storeId", storeId)
                .data("rewardsEnabled", rewardsEnabled)
                .data("minItems", RewardRules.MIN_ITEMS)
                .data("ratePercent", RewardRules.RATE.movePointRight(2).intValue())
                .render();
    }

    @GET
    @Path("/rewards/summary")
    @Produces(MediaType.APPLICATION_JSON)
    public RewardSummary rewardsSummary(@QueryParam("name") String customerName) {
        if (!rewardsEnabled) {
            throw new jakarta.ws.rs.NotFoundException();
        }
        return rewardLedgerStore.summary(customerName);
    }

    @GET
    @Path("/history")
    @Produces(MediaType.APPLICATION_JSON)
    public List<Customer360> history(@QueryParam("name") String customerName) {
        return customer360HistoryStore.getHistory(customerName);
    }
}
