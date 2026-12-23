<?php

namespace App\Services;

use App\Models\CashierShift;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\SalesReturn;
use App\Models\SalesReturnItem;
use App\Models\StockMovement;
use App\Models\Transaction;
use App\Models\TransactionItem;
use App\Models\User;
use Carbon\Carbon;
use Exception;

/**
 * Returns / exchanges: items from a past sale are returned and their value is
 * applied as credit toward a new sale in the same visit.
 *
 * Both methods must run inside the caller's DB transaction.
 */
class SalesReturnService
{
    /**
     * Validate the requested return lines against the original sale and price them
     * at what the customer actually paid (line discounts plus a prorated share of
     * order-level / SC-PWD discounts).
     *
     * @param  array<int, array{transaction_item_id:int, quantity:int, disposition:string}>  $lines
     * @return array{transaction: Transaction, lines: array<int, array<string, mixed>>, total_credit: float}
     *
     * @throws Exception
     */
    public function validateAndPrice(int $originalTransactionId, array $lines): array
    {
        $transaction = Transaction::whereKey($originalTransactionId)->lockForUpdate()->first();

        if (! $transaction) {
            throw new Exception('Original sale for this return was not found.');
        }
        if ($transaction->status !== 'completed') {
            throw new Exception("Sale {$transaction->invoice_number} is {$transaction->status} and cannot be returned.");
        }

        $items = TransactionItem::with('product')
            ->where('transaction_id', $transaction->id)
            ->lockForUpdate()
            ->get()
            ->keyBy('id');

        $itemsNetTotal = (float) $items->sum(fn (TransactionItem $i) => (float) $i->total_amount);
        // Share of each line's net that the customer actually paid after order-level discounts.
        $paidRatio = $itemsNetTotal > 0 ? min(1.0, (float) $transaction->total_amount / $itemsNetTotal) : 0.0;

        $alreadyReturned = SalesReturnItem::whereIn('transaction_item_id', $items->keys())
            ->selectRaw('transaction_item_id, SUM(quantity) as qty')
            ->groupBy('transaction_item_id')
            ->pluck('qty', 'transaction_item_id');

        $requestedPerItem = [];
        $priced = [];
        $totalCredit = 0.0;

        foreach ($lines as $line) {
            $itemId = (int) $line['transaction_item_id'];
            $qty = (int) $line['quantity'];

            if ($qty <= 0) {
                continue;
            }

            $item = $items->get($itemId);
            if (! $item) {
                throw new Exception("Returned item does not belong to sale {$transaction->invoice_number}.");
            }

            $requestedPerItem[$itemId] = ($requestedPerItem[$itemId] ?? 0) + $qty;
            $remaining = (int) $item->quantity - (int) ($alreadyReturned[$itemId] ?? 0);
            $name = $item->product?->brand_name ?? 'item';

            if ($requestedPerItem[$itemId] > $remaining) {
                throw new Exception("Cannot return {$requestedPerItem[$itemId]} of '{$name}': only {$remaining} left returnable on {$transaction->invoice_number}.");
            }

            $unitCredit = $item->quantity > 0
                ? round(((float) $item->total_amount / (int) $item->quantity) * $paidRatio, 2)
                : 0.0;
            $credit = round($unitCredit * $qty, 2);
            $totalCredit += $credit;

            $priced[] = [
                'item' => $item,
                'quantity' => $qty,
                'quantity_in_base_units' => $qty * max(1, (int) $item->conversion_factor),
                'unit_credit' => $unitCredit,
                'credit_amount' => $credit,
                'disposition' => $line['disposition'] === 'waste' ? 'waste' : 'restock',
            ];
        }

        if (empty($priced)) {
            throw new Exception('Select at least one item to return.');
        }

        return [
            'transaction' => $transaction,
            'lines' => $priced,
            'total_credit' => round($totalCredit, 2),
        ];
    }

    /**
     * Persist the return, restock resellable items, and link it to the exchange sale.
     *
     * @param  array{transaction: Transaction, lines: array<int, array<string, mixed>>, total_credit: float}  $priced
     *
     * @throws Exception
     */
    public function record(
        array $priced,
        Transaction $exchangeTransaction,
        User $user,
        ?CashierShift $shift,
        ?string $reason
    ): SalesReturn {
        $returnNumber = $this->nextReturnNumber();

        $salesReturn = SalesReturn::create([
            'return_number' => $returnNumber,
            'original_transaction_id' => $priced['transaction']->id,
            'exchange_transaction_id' => $exchangeTransaction->id,
            'cashier_id' => $user->id,
            'cashier_shift_id' => $shift?->id,
            'total_credit' => $priced['total_credit'],
            'reason' => $reason,
        ]);

        foreach ($priced['lines'] as $line) {
            /** @var TransactionItem $item */
            $item = $line['item'];
            $batchId = null;

            if ($line['disposition'] === 'restock') {
                $batchId = $this->restock($item, $line['quantity'], $line['quantity_in_base_units'], $returnNumber, $user);
            }

            SalesReturnItem::create([
                'sales_return_id' => $salesReturn->id,
                'transaction_item_id' => $item->id,
                'product_id' => $item->product_id,
                'product_batch_id' => $batchId ?? $item->product_batch_id,
                'unit_of_measure_id' => $item->unit_of_measure_id,
                'quantity' => $line['quantity'],
                'quantity_in_base_units' => $line['quantity_in_base_units'],
                'unit_credit' => $line['unit_credit'],
                'credit_amount' => $line['credit_amount'],
                'disposition' => $line['disposition'],
            ]);
        }

        return $salesReturn;
    }

    /**
     * Put returned base units back into sellable stock. Returns the batch used (if any).
     *
     * @throws Exception
     */
    private function restock(TransactionItem $item, int $qty, int $baseUnits, string $returnNumber, User $user): ?int
    {
        $product = Product::whereKey($item->product_id)->lockForUpdate()->firstOrFail();
        $today = now()->toDateString();

        if (! $product->track_batch_expiry) {
            $before = max(0, (int) $product->stock_quantity);
            $after = $before + $baseUnits;
            $product->update(['stock_quantity' => $after]);

            $this->logMovement($product->id, null, $item, $qty, $baseUnits, $before, $after, $returnNumber, $user, 'Returned to stock');

            return null;
        }

        // Prefer the batches this sale was dispensed from (latest expiry first), then any
        // other unexpired batch of the product.
        $saleBatchIds = StockMovement::where('reference_id', $item->transaction?->invoice_number ?? '')
            ->where('product_id', $product->id)
            ->where('movement_type', 'sale')
            ->whereNotNull('product_batch_id')
            ->pluck('product_batch_id')
            ->push($item->product_batch_id)
            ->filter()
            ->unique();

        $batchQuery = fn () => ProductBatch::where('product_id', $product->id)
            ->whereIn('status', ['active', 'near_expiry', 'depleted'])
            ->where('expiry_date', '>', $today)
            ->orderByDesc('expiry_date')
            ->orderByDesc('id')
            ->lockForUpdate();

        $batch = $saleBatchIds->isNotEmpty()
            ? $batchQuery()->whereIn('id', $saleBatchIds)->first()
            : null;
        $batch ??= $batchQuery()->first();

        if (! $batch) {
            throw new Exception("No unexpired batch to restock '{$product->brand_name}'. Mark it as Waste instead.");
        }

        $before = (int) ProductBatch::where('product_id', $product->id)
            ->whereIn('status', ['active', 'near_expiry'])
            ->sum('quantity_remaining');

        $batch->quantity_remaining = (int) $batch->quantity_remaining + $baseUnits;
        if ($batch->status === 'depleted') {
            $batch->status = 'active';
        }
        $batch->save();

        $this->logMovement(
            $product->id,
            $batch->id,
            $item,
            $qty,
            $baseUnits,
            $before,
            $before + $baseUnits,
            $returnNumber,
            $user,
            "Returned to batch {$batch->batch_number}"
        );

        return $batch->id;
    }

    private function logMovement(
        int $productId,
        ?int $batchId,
        TransactionItem $item,
        int $qty,
        int $baseUnits,
        int $before,
        int $after,
        string $returnNumber,
        User $user,
        string $note
    ): void {
        StockMovement::create([
            'product_id' => $productId,
            'product_batch_id' => $batchId,
            'unit_of_measure_id' => $item->unit_of_measure_id,
            'movement_type' => 'return',
            'quantity' => $qty,
            'quantity_in_base_units' => $baseUnits,
            'balance_before' => $before,
            'balance_after' => $after,
            'reference_type' => 'sales_return',
            'reference_id' => $returnNumber,
            'user_id' => $user->id,
            'notes' => "{$note} via {$returnNumber}",
        ]);
    }

    private function nextReturnNumber(): string
    {
        $datePrefix = Carbon::now()->format('Ymd');
        $latest = SalesReturn::where('return_number', 'like', "RET-{$datePrefix}-%")
            ->orderByDesc('id')
            ->lockForUpdate()
            ->first();

        $next = 1;
        if ($latest && preg_match('/-(\d+)$/', $latest->return_number, $m)) {
            $next = (int) $m[1] + 1;
        }

        return 'RET-'.$datePrefix.'-'.str_pad((string) $next, 4, '0', STR_PAD_LEFT);
    }
}
