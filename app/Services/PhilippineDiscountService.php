<?php

namespace App\Services;

class PhilippineDiscountService
{
    public const VAT_RATE = 0.12;

    public const SENIOR_PWD_DISCOUNT_RATE = 0.20;

    /**
     * Calculate itemized breakdown for a transaction given cart items, per-item discounts,
     * statutory/promo discount type, and optional order-wide ("all items") % or ₱ discount.
     *
     * @param  array<int, array<string, mixed>>  $items
     * @return array<string, mixed>
     */
    public function calculate(
        array $items,
        string $discountCode = 'NONE',
        float $customPercentage = 0.0,
        string $orderDiscountType = 'percent',
        float $orderDiscountValue = 0.0,
    ): array {
        $discountCode = strtoupper($discountCode);
        $isSeniorOrPwd = in_array($discountCode, ['SC', 'PWD', 'SENIOR', 'SENIOR_CITIZEN'], true);
        $normalizedOrderDiscType = strtolower($orderDiscountType) === 'fixed' ? 'fixed' : 'percent';
        $safeOrderDiscValue = max(0.0, $orderDiscountValue);

        $grossTotal = 0.0;
        $vatReliefAmount = 0.0;
        $itemDiscountTotal = 0.0;
        $statutoryDiscountTotal = 0.0;
        $promoTypeDiscountTotal = 0.0;

        $stagedItems = [];
        $orderDiscountEligibleBase = 0.0;

        // Pass 1: Resolve line gross, per-product manual discounts, and statutory SC/PWD lines
        foreach ($items as $item) {
            $unitPrice = (float) ($item['price'] ?? 0);
            $qty = (int) ($item['quantity'] ?? 1);
            $isVatable = (bool) ($item['is_vatable'] ?? true);
            $isDiscountable = (bool) ($item['sc_pwd_discountable'] ?? true);

            $lineGross = $unitPrice * $qty;
            $grossTotal += $lineGross;

            $itemDiscType = strtolower((string) ($item['item_discount_type'] ?? 'percent')) === 'fixed'
                ? 'fixed'
                : 'percent';
            $itemDiscValue = max(0.0, (float) ($item['item_discount_value'] ?? 0.0));
            $manualLineDiscount = 0.0;

            if ($itemDiscValue > 0) {
                if ($itemDiscType === 'percent') {
                    $clampedPct = min(100.0, $itemDiscValue);
                    $manualLineDiscount = round($lineGross * ($clampedPct / 100.0), 2);
                } else {
                    $manualLineDiscount = round(min($lineGross, $itemDiscValue), 2);
                }
            }

            if ($manualLineDiscount > 0) {
                $lineNetBeforeOrderDisc = max(0.0, $lineGross - $manualLineDiscount);
                $itemDiscountTotal += $manualLineDiscount;
                $orderDiscountEligibleBase += $lineNetBeforeOrderDisc;

                $stagedItems[] = [
                    'raw' => $item,
                    'mode' => 'manual_item',
                    'is_vatable' => $isVatable,
                    'line_gross' => $lineGross,
                    'vat_exempt_statutory' => 0.0,
                    'vat_relief' => 0.0,
                    'line_discount' => $manualLineDiscount,
                    'manual_discount_amount' => $manualLineDiscount,
                    'net_before_order_disc' => $lineNetBeforeOrderDisc,
                    'discount_applied' => $itemDiscType === 'percent'
                        ? "{$itemDiscValue}% Item Discount"
                        : 'Item Discount',
                ];
            } elseif ($isSeniorOrPwd && $isDiscountable) {
                if ($isVatable) {
                    $netOfVatUnitPrice = $unitPrice / (1 + self::VAT_RATE);
                    $lineVatExempt = $netOfVatUnitPrice * $qty;
                    $lineVatRelief = $lineGross - $lineVatExempt;
                } else {
                    $lineVatExempt = $lineGross;
                    $lineVatRelief = 0.0;
                }

                $lineDiscount = $lineVatExempt * self::SENIOR_PWD_DISCOUNT_RATE;
                $lineNet = $lineVatExempt - $lineDiscount;

                $vatReliefAmount += $lineVatRelief;
                $statutoryDiscountTotal += $lineDiscount;

                $stagedItems[] = [
                    'raw' => $item,
                    'mode' => 'statutory',
                    'is_vatable' => $isVatable,
                    'line_gross' => $lineGross,
                    'vat_exempt_statutory' => $lineVatExempt,
                    'vat_relief' => $lineVatRelief,
                    'line_discount' => $lineDiscount,
                    'manual_discount_amount' => 0.0,
                    'net_before_order_disc' => $lineNet,
                    'discount_applied' => '20% SC/PWD + VAT-Exempt',
                ];
            } else {
                $linePromoDisc = $customPercentage > 0
                    ? ($lineGross * ($customPercentage / 100.0))
                    : 0.0;
                $promoTypeDiscountTotal += $linePromoDisc;
                $lineNetBeforeOrderDisc = max(0.0, $lineGross - $linePromoDisc);
                $orderDiscountEligibleBase += $lineNetBeforeOrderDisc;

                $stagedItems[] = [
                    'raw' => $item,
                    'mode' => 'regular',
                    'is_vatable' => $isVatable,
                    'line_gross' => $lineGross,
                    'vat_exempt_statutory' => 0.0,
                    'vat_relief' => 0.0,
                    'line_discount' => $linePromoDisc,
                    'manual_discount_amount' => 0.0,
                    'net_before_order_disc' => $lineNetBeforeOrderDisc,
                    'discount_applied' => $customPercentage > 0 ? "{$customPercentage}% Promo" : 'None',
                ];
            }
        }

        // Pass 2: Compute order-wide ("all items") manual discount (% or ₱) across non-statutory lines
        $manualOrderDiscountTotal = 0.0;
        if ($safeOrderDiscValue > 0 && $orderDiscountEligibleBase > 0) {
            if ($normalizedOrderDiscType === 'percent') {
                $clampedOrderPct = min(100.0, $safeOrderDiscValue);
                $manualOrderDiscountTotal = round($orderDiscountEligibleBase * ($clampedOrderPct / 100.0), 2);
            } else {
                $manualOrderDiscountTotal = round(min($orderDiscountEligibleBase, $safeOrderDiscValue), 2);
            }
        }

        $vatableSales = 0.0;
        $vatAmount = 0.0;
        $vatExemptSales = 0.0;
        $netPayable = 0.0;
        $processedItems = [];
        $remainingOrderDiscToAllocate = $manualOrderDiscountTotal;

        $eligibleIndices = [];
        foreach ($stagedItems as $idx => $st) {
            if ($st['mode'] !== 'statutory' && $st['net_before_order_disc'] > 0) {
                $eligibleIndices[] = $idx;
            }
        }
        $lastEligibleIdx = ! empty($eligibleIndices) ? end($eligibleIndices) : null;

        foreach ($stagedItems as $idx => $st) {
            if ($st['mode'] === 'statutory') {
                $vatExemptSales += $st['vat_exempt_statutory'];
                $lineFinalNet = $st['net_before_order_disc'];
                $netPayable += $lineFinalNet;

                $processedItems[] = array_merge($st['raw'], [
                    'line_gross' => round($st['line_gross'], 2),
                    'vat_exempt' => round($st['vat_exempt_statutory'], 2),
                    'vat_relief' => round($st['vat_relief'], 2),
                    'discount_amount' => round($st['line_discount'], 2),
                    'manual_discount_amount' => 0.0,
                    'order_discount_share' => 0.0,
                    'line_net' => round($lineFinalNet, 2),
                    'discount_applied' => $st['discount_applied'],
                ]);

                continue;
            }

            $orderDiscShare = 0.0;
            if ($manualOrderDiscountTotal > 0 && $orderDiscountEligibleBase > 0 && $st['net_before_order_disc'] > 0) {
                if ($idx === $lastEligibleIdx) {
                    $orderDiscShare = min($st['net_before_order_disc'], max(0.0, $remainingOrderDiscToAllocate));
                } else {
                    $ratio = $st['net_before_order_disc'] / $orderDiscountEligibleBase;
                    $orderDiscShare = min(
                        $st['net_before_order_disc'],
                        round($manualOrderDiscountTotal * $ratio, 2)
                    );
                    $remainingOrderDiscToAllocate = round($remainingOrderDiscToAllocate - $orderDiscShare, 2);
                }
            }

            $lineFinalNet = max(0.0, $st['net_before_order_disc'] - $orderDiscShare);
            $lineVatExempt = 0.0;

            if ($st['is_vatable']) {
                $lineVatable = $lineFinalNet / (1 + self::VAT_RATE);
                $lineVat = $lineFinalNet - $lineVatable;
                $vatableSales += $lineVatable;
                $vatAmount += $lineVat;
            } else {
                $lineVatExempt = $lineFinalNet;
                $vatExemptSales += $lineVatExempt;
            }

            $netPayable += $lineFinalNet;

            $processedItems[] = array_merge($st['raw'], [
                'line_gross' => round($st['line_gross'], 2),
                'vat_exempt' => round($lineVatExempt, 2),
                'vat_relief' => 0.0,
                'discount_amount' => round($st['line_discount'] + $orderDiscShare, 2),
                'manual_discount_amount' => round($st['manual_discount_amount'], 2),
                'order_discount_share' => round($orderDiscShare, 2),
                'line_net' => round($lineFinalNet, 2),
                'discount_applied' => $st['discount_applied'],
            ]);
        }

        $discountTotal = $itemDiscountTotal + $statutoryDiscountTotal + $promoTypeDiscountTotal + $manualOrderDiscountTotal;

        return [
            'gross_total' => round($grossTotal, 2),
            'vatable_sales' => round($vatableSales, 2),
            'vat_amount' => round($vatAmount, 2),
            'vat_exempt_sales' => round($vatExemptSales, 2),
            'vat_relief_amount' => round($vatReliefAmount, 2),
            'discount_total' => round($discountTotal, 2),
            'item_discount_total' => round($itemDiscountTotal, 2),
            'order_discount_total' => round($manualOrderDiscountTotal, 2),
            'statutory_discount_total' => round($statutoryDiscountTotal, 2),
            'net_payable' => round($netPayable, 2),
            'discount_type' => $discountCode,
            'items' => $processedItems,
        ];
    }
}
