<?php

namespace App\Services;

class PhilippineDiscountService
{
    public const VAT_RATE = 0.12;

    public const SENIOR_PWD_DISCOUNT_RATE = 0.20;

    /**
     * Calculate itemized breakdown for a transaction given cart items and discount settings.
     *
     * @param  array<int, array<string, mixed>>  $items
     * @return array<string, mixed>
     */
    public function calculate(array $items, string $discountCode = 'NONE', float $customPercentage = 0.0): array
    {
        $discountCode = strtoupper($discountCode);
        $isSeniorOrPwd = in_array($discountCode, ['SC', 'PWD', 'SENIOR', 'SENIOR_CITIZEN'], true);

        $grossTotal = 0.0;
        $vatableSales = 0.0;
        $vatAmount = 0.0;
        $vatExemptSales = 0.0;
        $vatReliefAmount = 0.0;
        $discountTotal = 0.0;
        $itemDiscountTotal = 0.0;
        $statutoryDiscountTotal = 0.0;
        $netPayable = 0.0;

        $processedItems = [];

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

            $lineVatExempt = 0.0;
            $lineVatAmount = 0.0;
            $lineVatableSales = 0.0;
            $lineDiscount = 0.0;
            $lineVatRelief = 0.0;

            if ($manualLineDiscount > 0) {
                // EXPLICIT PER-PRODUCT DISCOUNT CHOSEN BY CASHIER (₱ OR %)
                $lineDiscount = $manualLineDiscount;
                $lineNet = max(0.0, $lineGross - $lineDiscount);

                if ($isVatable) {
                    $lineVatableSales = $lineNet / (1 + self::VAT_RATE);
                    $lineVatAmount = $lineNet - $lineVatableSales;

                    $vatableSales += $lineVatableSales;
                    $vatAmount += $lineVatAmount;
                } else {
                    $lineVatExempt = $lineNet;
                    $vatExemptSales += $lineVatExempt;
                }

                $itemDiscountTotal += $lineDiscount;
                $discountTotal += $lineDiscount;
                $netPayable += $lineNet;

                $processedItems[] = array_merge($item, [
                    'line_gross' => round($lineGross, 2),
                    'vat_exempt' => round($lineVatExempt, 2),
                    'vat_relief' => 0.0,
                    'discount_amount' => round($lineDiscount, 2),
                    'manual_discount_amount' => round($manualLineDiscount, 2),
                    'line_net' => round($lineNet, 2),
                    'discount_applied' => $itemDiscType === 'percent'
                        ? "{$itemDiscValue}% Item Discount"
                        : 'Item Discount',
                ]);
            } elseif ($isSeniorOrPwd && $isDiscountable) {
                // PHILIPPINE SENIOR / PWD STATUTORY BENEFIT (RA 9994 / RA 10754)
                if ($isVatable) {
                    // Step 1: Strip 12% VAT
                    $netOfVatUnitPrice = $unitPrice / (1 + self::VAT_RATE);
                    $lineVatExempt = $netOfVatUnitPrice * $qty;
                    $lineVatRelief = $lineGross - $lineVatExempt; // 12% VAT waived
                } else {
                    // Already VAT-exempt (e.g. TRAIN Law hypertension/diabetes med)
                    $lineVatExempt = $lineGross;
                    $lineVatRelief = 0.0;
                }

                // Step 2: Apply 20% discount on Net of VAT price
                $lineDiscount = $lineVatExempt * self::SENIOR_PWD_DISCOUNT_RATE;
                $lineNet = $lineVatExempt - $lineDiscount;

                $vatExemptSales += $lineVatExempt;
                $vatReliefAmount += $lineVatRelief;
                $statutoryDiscountTotal += $lineDiscount;
                $discountTotal += $lineDiscount;
                $netPayable += $lineNet;

                $processedItems[] = array_merge($item, [
                    'line_gross' => round($lineGross, 2),
                    'vat_exempt' => round($lineVatExempt, 2),
                    'vat_relief' => round($lineVatRelief, 2),
                    'discount_amount' => round($lineDiscount, 2),
                    'manual_discount_amount' => 0.0,
                    'line_net' => round($lineNet, 2),
                    'discount_applied' => '20% SC/PWD + VAT-Exempt',
                ]);
            } else {
                // REGULAR / GROCERY / NON-SENIOR ITEM
                if ($customPercentage > 0) {
                    $lineDiscount = $lineGross * ($customPercentage / 100);
                    $discountTotal += $lineDiscount;
                }

                $lineNet = max(0.0, $lineGross - $lineDiscount);

                if ($isVatable) {
                    $lineVatableSales = $lineNet / (1 + self::VAT_RATE);
                    $lineVatAmount = $lineNet - $lineVatableSales;

                    $vatableSales += $lineVatableSales;
                    $vatAmount += $lineVatAmount;
                } else {
                    $lineVatExempt = $lineNet;
                    $vatExemptSales += $lineVatExempt;
                }

                $netPayable += $lineNet;

                $processedItems[] = array_merge($item, [
                    'line_gross' => round($lineGross, 2),
                    'vat_exempt' => round($lineVatExempt, 2),
                    'vat_relief' => 0.0,
                    'discount_amount' => round($lineDiscount, 2),
                    'manual_discount_amount' => 0.0,
                    'line_net' => round($lineNet, 2),
                    'discount_applied' => $customPercentage > 0 ? "{$customPercentage}% Promo" : 'None',
                ]);
            }
        }

        return [
            'gross_total' => round($grossTotal, 2),
            'vatable_sales' => round($vatableSales, 2),
            'vat_amount' => round($vatAmount, 2),
            'vat_exempt_sales' => round($vatExemptSales, 2),
            'vat_relief_amount' => round($vatReliefAmount, 2),
            'discount_total' => round($discountTotal, 2),
            'item_discount_total' => round($itemDiscountTotal, 2),
            'statutory_discount_total' => round($statutoryDiscountTotal, 2),
            'net_payable' => round($netPayable, 2),
            'discount_type' => $discountCode,
            'items' => $processedItems,
        ];
    }
}
