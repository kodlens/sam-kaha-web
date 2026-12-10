<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\StockMovement;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class BatchController extends Controller
{
    /**
     * Display a listing of product batches & expiry alert center.
     */
    public function index(Request $request): Response
    {
        $search = trim((string) $request->input('search', ''));
        $perPage = (int) $request->input('per_page', 10);
        $perPage = in_array($perPage, [10, 20, 50, 100], true) ? $perPage : 10;
        $status = $request->input('status');
        $urgency = $request->input('urgency');
        $productId = $request->input('product_id');

        $now = Carbon::now();

        $query = ProductBatch::with(['product.baseUnit.unitOfMeasure']);

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('batch_number', 'like', "%{$search}%")
                    ->orWhere('supplier_name', 'like', "%{$search}%")
                    ->orWhere('supplier_invoice_no', 'like', "%{$search}%")
                    ->orWhereHas('product', function ($pq) use ($search) {
                        $pq->where('brand_name', 'like', "%{$search}%")
                            ->orWhere('generic_name', 'like', "%{$search}%")
                            ->orWhere('sku', 'like', "%{$search}%")
                            ->orWhere('barcode', 'like', "%{$search}%")
                            ->orWhereHas('units', fn ($uq) => $uq->where('barcode', 'like', "%{$search}%"));
                    });
            });
        }

        if ($productId) {
            $query->where('product_id', $productId);
        }

        if ($urgency === '30_days') {
            $query->where('quantity_remaining', '>', 0)
                ->whereBetween('expiry_date', [$now->toDateString(), $now->copy()->addDays(30)->toDateString()]);
        } elseif ($urgency === '60_days') {
            $query->where('quantity_remaining', '>', 0)
                ->whereBetween('expiry_date', [$now->toDateString(), $now->copy()->addDays(60)->toDateString()]);
        } elseif ($urgency === '90_days') {
            $query->where('quantity_remaining', '>', 0)
                ->whereBetween('expiry_date', [$now->toDateString(), $now->copy()->addDays(90)->toDateString()]);
        }

        if ($status && $status !== 'all') {
            if ($status === 'expired') {
                $query->where('expiry_date', '<=', $now->toDateString());
            } elseif ($status === 'near_expiry') {
                $query->where('quantity_remaining', '>', 0)
                    ->whereBetween('expiry_date', [$now->toDateString(), $now->copy()->addDays(90)->toDateString()]);
            } else {
                $query->where('status', $status);
            }
        }

        // FEFO Ordering: batches expiring earliest appear first!
        // Server-side pagination: only the requested page is loaded and sent to the client.
        $batches = $query->orderBy('expiry_date', 'asc')
            ->orderBy('id', 'asc')
            ->paginate($perPage)
            ->withQueryString();

        // Calculate summary KPI statistics
        // Aggregated in SQL instead of loading every batch into memory.
        $totals = ProductBatch::query()
            ->selectRaw('COUNT(*) as total_batches')
            ->selectRaw('COALESCE(SUM(quantity_remaining), 0) as total_units')
            ->selectRaw('COALESCE(SUM(unit_cost * quantity_remaining), 0) as total_value')
            ->first();
        $totalBatches = (int) $totals->total_batches;
        $totalUnitsInStock = (int) $totals->total_units;
        $totalInventoryValue = (float) $totals->total_value;

        $criticalExpiryCount = ProductBatch::where('quantity_remaining', '>', 0)
            ->whereBetween('expiry_date', [$now->toDateString(), $now->copy()->addDays(30)->toDateString()])
            ->count();

        $nearExpiryCount = ProductBatch::where('quantity_remaining', '>', 0)
            ->whereBetween('expiry_date', [$now->toDateString(), $now->copy()->addDays(90)->toDateString()])
            ->count();

        $expiredCount = ProductBatch::where('quantity_remaining', '>', 0)
            ->where('expiry_date', '<=', $now->toDateString())
            ->count();

        $quarantinedCount = ProductBatch::where('status', 'quarantined')->count();

        // Available FEFO-tracked products (medicines & perishable goods) for batch receiving dropdown
        $products = Product::active()
            ->where('track_batch_expiry', true)
            ->with('baseUnit.unitOfMeasure')
            ->orderBy('brand_name', 'asc')
            ->get(['id', 'brand_name', 'generic_name', 'dosage_strength', 'sku', 'product_type', 'track_batch_expiry']);

        return Inertia::render('admin/batches/index', [
            'batches' => $batches,
            'products' => $products,
            'metrics' => [
                'totalBatches' => $totalBatches,
                'totalUnitsInStock' => $totalUnitsInStock,
                'totalInventoryValue' => $totalInventoryValue,
                'criticalExpiryCount' => $criticalExpiryCount,
                'nearExpiryCount' => $nearExpiryCount,
                'expiredCount' => $expiredCount,
                'quarantinedCount' => $quarantinedCount,
            ],
            'filters' => [
                'search' => $search,
                'per_page' => $perPage,
                'status' => $status ?? 'all',
                'urgency' => $urgency ?? '',
                'product_id' => $productId ?? '',
            ],
        ]);
    }

    /**
     * JSON list of a product's batches that still matter for adjustment
     * (anything not fully depleted), used by the Product Masterlist quick actions.
     */
    public function productBatches(Product $product): JsonResponse
    {
        $batches = ProductBatch::where('product_id', $product->id)
            ->where(function ($q) {
                $q->where('quantity_remaining', '>', 0)
                    ->orWhereNotIn('status', ['depleted']);
            })
            ->orderBy('expiry_date')
            ->orderBy('id')
            ->get([
                'id',
                'batch_number',
                'expiry_date',
                'quantity_received',
                'quantity_remaining',
                'unit_cost',
                'status',
                'supplier_name',
            ]);

        return response()->json([
            'success' => true,
            'batches' => $batches,
        ]);
    }

    /**
     * Receive new inventory stock / batch.
     */
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'product_id' => ['required', 'exists:products,id'],
            // Leave blank to auto-generate: LOT-{YYYY}-{NNN}
            'batch_number' => ['nullable', 'string', 'max:100'],
            'expiry_date' => ['required', 'date', 'after:today'],
            'manufacturing_date' => ['nullable', 'date'],
            'received_date' => ['nullable', 'date'],
            'quantity_received' => ['required', 'integer', 'min:1'],
            'unit_cost' => ['required', 'numeric', 'min:0'],
            'supplier_name' => ['nullable', 'string', 'max:150'],
            'supplier_invoice_no' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:500'],
        ], [
            'expiry_date.after' => 'Cannot receive already-expired batches into active inventory.',
        ]);

        $expiryDate = Carbon::parse($validated['expiry_date']);
        $daysUntil = Carbon::now()->diffInDays($expiryDate, false);

        $status = 'active';
        if ($daysUntil <= 90) {
            $status = 'near_expiry';
        }

        $batchNumber = null;

        DB::transaction(function () use ($validated, $status, $request, &$batchNumber) {
            $product = Product::with('baseUnit')->lockForUpdate()->findOrFail($validated['product_id']);
            $today = Carbon::now()->toDateString();

            $batchNumber = ! empty($validated['batch_number'])
                ? strtoupper(trim($validated['batch_number']))
                : $this->generateBatchNumber();

            $balanceBefore = (int) ProductBatch::where('product_id', $product->id)
                ->whereIn('status', ['active', 'near_expiry'])
                ->where('quantity_remaining', '>', 0)
                ->where('expiry_date', '>', $today)
                ->sum('quantity_remaining');

            $qtyReceived = (int) $validated['quantity_received'];

            $batch = ProductBatch::create([
                'product_id' => $validated['product_id'],
                'batch_number' => $batchNumber,
                'expiry_date' => $validated['expiry_date'],
                'manufacturing_date' => $validated['manufacturing_date'] ?? null,
                'received_date' => $validated['received_date'] ?? $today,
                'quantity_received' => $qtyReceived,
                'quantity_remaining' => $qtyReceived,
                'unit_cost' => $validated['unit_cost'],
                'supplier_name' => $validated['supplier_name'] ?? null,
                'supplier_invoice_no' => $validated['supplier_invoice_no'] ?? null,
                'status' => $status,
                'notes' => $validated['notes'] ?? null,
            ]);

            $refId = ! empty($validated['supplier_invoice_no'])
                ? $validated['supplier_invoice_no']
                : ('RCV-' . Carbon::now()->format('Ymd-His'));

            StockMovement::create([
                'product_id' => $product->id,
                'product_batch_id' => $batch->id,
                'unit_of_measure_id' => $product->baseUnit?->unit_of_measure_id,
                'movement_type' => 'purchase_receiving',
                'quantity' => $qtyReceived,
                'quantity_in_base_units' => $qtyReceived,
                'balance_before' => $balanceBefore,
                'balance_after' => $balanceBefore + $qtyReceived,
                'reference_type' => 'batch_receive',
                'reference_id' => $refId,
                'user_id' => $request->user()?->id,
                'notes' => $validated['notes'] ?? ("Received Batch {$batch->batch_number}" . ($batch->supplier_name ? " from {$batch->supplier_name}" : '')),
            ]);
        });

        return redirect()->back()->with('success', "Stock received for Batch '{$batchNumber}' successfully.");
    }

    /**
     * Next free auto lot number: LOT-{YYYY}-{NNN}, e.g. LOT-2026-001.
     * Sequential across all batches for the year, so numbers never repeat.
     */
    private function generateBatchNumber(): string
    {
        $prefix = 'LOT-' . Carbon::now()->format('Y') . '-';

        // Lock matching rows so two simultaneous receipts can't take the same number.
        $existing = ProductBatch::where('batch_number', 'like', $prefix . '%')
            ->lockForUpdate()
            ->pluck('batch_number');

        $seq = 1;
        foreach ($existing as $number) {
            $suffix = substr((string) $number, strlen($prefix));
            if (ctype_digit($suffix)) {
                $seq = max($seq, (int) $suffix + 1);
            }
        }

        return $prefix . str_pad((string) $seq, 3, '0', STR_PAD_LEFT);
    }

    /**
     * Update the batch information.
     */
    public function update(Request $request, ProductBatch $batch): RedirectResponse
    {
        $validated = $request->validate([
            'batch_number' => ['required', 'string', 'max:100'],
            'expiry_date' => ['required', 'date'],
            'unit_cost' => ['required', 'numeric', 'min:0'],
            'supplier_name' => ['nullable', 'string', 'max:150'],
            'supplier_invoice_no' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $batch->update([
            'batch_number' => strtoupper($validated['batch_number']),
            'expiry_date' => $validated['expiry_date'],
            'unit_cost' => $validated['unit_cost'],
            'supplier_name' => $validated['supplier_name'] ?? null,
            'supplier_invoice_no' => $validated['supplier_invoice_no'] ?? null,
            'notes' => $validated['notes'] ?? null,
        ]);

        return redirect()->back()->with('success', "Batch '{$batch->batch_number}' updated successfully.");
    }

    /**
     * Quarantine a batch to prevent dispensing.
     */
    public function quarantine(ProductBatch $batch): RedirectResponse
    {
        $newStatus = $batch->status === 'quarantined' ? 'active' : 'quarantined';
        $batch->update(['status' => $newStatus]);

        $msg = $newStatus === 'quarantined'
            ? "Batch '{$batch->batch_number}' has been quarantined and locked from dispensing."
            : "Batch '{$batch->batch_number}' quarantine lifted. Available for dispensing.";

        return redirect()->back()->with('success', $msg);
    }

    /**
     * Adjust stock count for shrinkage, damage, audit, or write-off.
     */
    public function adjustStock(Request $request, ProductBatch $batch): RedirectResponse
    {
        $validated = $request->validate([
            'quantity_remaining' => ['required', 'integer', 'min:0'],
            'reason' => ['required', 'string', 'max:255'],
        ]);

        $prev = (int) $batch->quantity_remaining;
        $newQty = (int) $validated['quantity_remaining'];
        $diff = $newQty - $prev;

        if ($diff !== 0) {
            DB::transaction(function () use ($batch, $prev, $newQty, $diff, $validated, $request) {
                $product = Product::with('baseUnit')->findOrFail($batch->product_id);
                $today = Carbon::now()->toDateString();

                $overallBefore = (int) ProductBatch::where('product_id', $product->id)
                    ->whereIn('status', ['active', 'near_expiry'])
                    ->where('quantity_remaining', '>', 0)
                    ->where('expiry_date', '>', $today)
                    ->sum('quantity_remaining');

                $batch->update([
                    'quantity_remaining' => $newQty,
                    'status' => $newQty <= 0 && $batch->status !== 'expired' && $batch->status !== 'quarantined' ? 'depleted' : $batch->status,
                    'notes' => trim(($batch->notes ? "{$batch->notes}\n" : '') . '[' . now()->format('Y-m-d H:i') . "] Adjusted from {$prev} to {$newQty} ({$validated['reason']})"),
                ]);

                $overallAfter = (int) ProductBatch::where('product_id', $product->id)
                    ->whereIn('status', ['active', 'near_expiry'])
                    ->where('quantity_remaining', '>', 0)
                    ->where('expiry_date', '>', $today)
                    ->sum('quantity_remaining');

                StockMovement::create([
                    'product_id' => $product->id,
                    'product_batch_id' => $batch->id,
                    'unit_of_measure_id' => $product->baseUnit?->unit_of_measure_id,
                    'movement_type' => $diff > 0 ? 'adjustment_in' : 'adjustment_out',
                    'quantity' => abs($diff),
                    'quantity_in_base_units' => $diff,
                    'balance_before' => $overallBefore,
                    'balance_after' => $overallAfter,
                    'reference_type' => 'batch_adjustment',
                    'reference_id' => 'BADJ-' . now()->format('Ymd-His'),
                    'user_id' => $request->user()?->id,
                    'notes' => "Batch {$batch->batch_number}: {$validated['reason']}",
                ]);
            });
        }

        return redirect()->back()->with('success', "Stock adjusted by {$diff} units for Batch '{$batch->batch_number}'.");
    }
}
