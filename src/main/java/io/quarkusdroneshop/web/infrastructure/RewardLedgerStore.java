package io.quarkusdroneshop.web.infrastructure;

import io.quarkusdroneshop.web.domain.RewardEvent;
import io.quarkusdroneshop.web.domain.RewardSummary;
import org.eclipse.microprofile.reactive.messaging.Incoming;
import org.jboss.logging.Logger;

import jakarta.enterprise.context.ApplicationScoped;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * rewards トピックを独立したコンシューマグループで購読し、顧客ごとのポイント獲得履歴をオンメモリに蓄積する。
 * /rewards ページの残高・履歴はここから返す。Pod 再起動でリセットされる (起動時に earliest から再構築する) ため、
 * トピックの保持期間を超えた分は復元できない。永続的な残高管理は backend 側の責務 (未実装)。
 */
@ApplicationScoped
public class RewardLedgerStore {

    static final int MAX_ENTRIES_PER_CUSTOMER = 200;
    static final int MAX_CUSTOMERS = 10_000;

    private final Logger logger = Logger.getLogger(RewardLedgerStore.class);

    /** customer key -> (orderId -> entry)。orderId で重複排除 (再配信・バックフィル対策)。 */
    private final ConcurrentHashMap<String, Map<String, RewardSummary.Entry>> ledger = new ConcurrentHashMap<>();

    @Incoming("rewards-ledger")
    public void onReward(RewardEvent event) {
        if (event == null || event.customerName == null || event.rewardAmount == null) {
            return;
        }
        record(event, Instant.now().toEpochMilli());
    }

    void record(RewardEvent event, long receivedAt) {
        String key = key(event.customerName);
        if (!ledger.containsKey(key) && ledger.size() >= MAX_CUSTOMERS) {
            logger.warnf("reward ledger full (%d customers); dropping event for %s", MAX_CUSTOMERS, key);
            return;
        }
        Map<String, RewardSummary.Entry> entries =
                ledger.computeIfAbsent(key, k -> new LinkedHashMap<>());
        synchronized (entries) {
            String orderId = event.orderId != null ? event.orderId : "unknown-" + receivedAt;
            entries.putIfAbsent(orderId, new RewardSummary.Entry(orderId, event.rewardAmount, receivedAt));
            while (entries.size() > MAX_ENTRIES_PER_CUSTOMER) {
                entries.remove(entries.keySet().iterator().next());
            }
        }
    }

    public RewardSummary summary(String customerName) {
        RewardSummary summary = new RewardSummary();
        summary.customerName = customerName;
        if (customerName == null || customerName.isBlank()) {
            return summary;
        }
        Map<String, RewardSummary.Entry> entries = ledger.get(key(customerName));
        if (entries == null) {
            return summary;
        }
        List<RewardSummary.Entry> list;
        synchronized (entries) {
            list = new ArrayList<>(entries.values());
        }
        BigDecimal total = BigDecimal.ZERO;
        for (RewardSummary.Entry e : list) {
            total = total.add(e.amount);
        }
        java.util.Collections.reverse(list); // 新しい順
        summary.entries = list;
        summary.orderCount = list.size();
        summary.totalPoints = total;
        return summary;
    }

    private static String key(String name) {
        return name.trim().toLowerCase(Locale.ROOT);
    }
}
