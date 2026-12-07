package io.quarkusdroneshop.web.infrastructure;

import io.quarkusdroneshop.web.domain.RewardEvent;
import io.quarkusdroneshop.web.domain.RewardSummary;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.*;

class RewardLedgerStoreTest {

    private static RewardEvent ev(String name, String orderId, String amount) {
        return new RewardEvent(name, orderId, new BigDecimal(amount));
    }

    @Test
    void sumsPointsAndListsNewestFirst() {
        RewardLedgerStore store = new RewardLedgerStore();
        store.record(ev("alice@example.com", "o1", "10.5"), 1000);
        store.record(ev("alice@example.com", "o2", "20"), 2000);

        RewardSummary s = store.summary("alice@example.com");

        assertEquals(0, new BigDecimal("30.5").compareTo(s.totalPoints));
        assertEquals(2, s.orderCount);
        assertEquals("o2", s.entries.get(0).orderId);
    }

    @Test
    void customerKeyIsCaseAndWhitespaceInsensitive() {
        RewardLedgerStore store = new RewardLedgerStore();
        store.record(ev("Alice@Example.com", "o1", "5"), 1);

        assertEquals(1, store.summary("  alice@example.COM ").orderCount);
    }

    @Test
    void duplicateOrderIdIsCountedOnce() {
        RewardLedgerStore store = new RewardLedgerStore();
        store.record(ev("bob", "o1", "7"), 1);
        store.record(ev("bob", "o1", "7"), 2); // 再配信・バックフィルの重複

        RewardSummary s = store.summary("bob");

        assertEquals(1, s.orderCount);
        assertEquals(0, new BigDecimal("7").compareTo(s.totalPoints));
    }

    @Test
    void unknownOrBlankCustomerYieldsEmptySummary() {
        RewardLedgerStore store = new RewardLedgerStore();

        assertEquals(0, store.summary("nobody").orderCount);
        assertEquals(0, store.summary(null).orderCount);
        assertEquals(0, store.summary("  ").orderCount);
    }

    @Test
    void entriesPerCustomerAreBounded() {
        RewardLedgerStore store = new RewardLedgerStore();
        for (int i = 0; i < RewardLedgerStore.MAX_ENTRIES_PER_CUSTOMER + 20; i++) {
            store.record(ev("carol", "o" + i, "1"), i);
        }

        assertEquals(RewardLedgerStore.MAX_ENTRIES_PER_CUSTOMER, store.summary("carol").orderCount);
    }

    @Test
    void ignoresIncompleteEvents() {
        RewardLedgerStore store = new RewardLedgerStore();
        store.onReward(null);
        store.onReward(new RewardEvent(null, "o1", BigDecimal.ONE));
        store.onReward(new RewardEvent("dave", "o1", null));

        assertEquals(0, store.summary("dave").orderCount);
    }
}
