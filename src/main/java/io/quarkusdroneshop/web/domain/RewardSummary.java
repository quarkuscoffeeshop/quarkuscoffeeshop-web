package io.quarkusdroneshop.web.domain;

import io.quarkus.runtime.annotations.RegisterForReflection;

import java.math.BigDecimal;
import java.util.List;

/** /rewards/summary の応答。web が受信した rewards イベントを集計したもの。 */
@RegisterForReflection
public class RewardSummary {

    @RegisterForReflection
    public static class Entry {
        public String orderId;
        public BigDecimal amount;
        public long receivedAt;

        public Entry() {}

        public Entry(String orderId, BigDecimal amount, long receivedAt) {
            this.orderId = orderId;
            this.amount = amount;
            this.receivedAt = receivedAt;
        }
    }

    public String customerName;
    public BigDecimal totalPoints = BigDecimal.ZERO;
    public int orderCount;
    public List<Entry> entries = List.of();
    public int minItems = RewardRules.MIN_ITEMS;
    public BigDecimal rate = RewardRules.RATE;
    /** true: 受信した rewards イベントの集計 (永続残高ではない) */
    public boolean cachedOnly = true;

    public RewardSummary() {}
}
