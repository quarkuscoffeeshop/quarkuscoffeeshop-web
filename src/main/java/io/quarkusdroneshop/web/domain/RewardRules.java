package io.quarkusdroneshop.web.domain;

import java.math.BigDecimal;

/**
 * リワードポイントの付与ルール (現状は web が注文受付時に計算している)。
 * 画面表示 (/rewards) と OrderService で同じ値を使うために一箇所にまとめる。
 */
public final class RewardRules {

    /** 1 注文あたりこの点数以上でポイント付与 */
    public static final int MIN_ITEMS = 5;
    /** 注文合計金額に対する還元率 (15%) */
    public static final BigDecimal RATE = new BigDecimal("0.15");

    private RewardRules() {}
}
