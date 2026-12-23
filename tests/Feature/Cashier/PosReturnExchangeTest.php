<?php

use App\Models\CashierShift;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\ProductUnit;
use App\Models\SalesReturn;
use App\Models\StockMovement;
use App\Models\Transaction;
use App\Models\UnitOfMeasure;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function () {
    // Safety guard: RefreshDatabase wipes tables. Never run against a non-test database.
    $db = config('database.connections.'.config('database.default').'.database');
    if ($db !== ':memory:' && ! str_ends_with((string) $db, '_test')) {
        $this->fail("Refusing to run destructive tests against database '{$db}'.");
    }

    $this->cashier = User::factory()->create(['role' => 'cashier', 'status' => 'active']);

    $this->shift = CashierShift::create([
        'cashier_id' => $this->cashier->id,
        'opening_float' => 1000,
        'expected_cash' => 1000,
        'status' => 'open',
        'opened_at' => now(),
    ]);

    $this->piece = UnitOfMeasure::create(['name' => 'Piece', 'short_code' => 'pc']);
    $this->box = UnitOfMeasure::create(['name' => 'Box', 'short_code' => 'box']);

    // Batch-tracked medicine: ₱5 / piece, ₱90 / box of 20.
    $this->medicine = Product::create([
        'product_type' => 'medicine',
        'brand_name' => 'Biogesic',
        'generic_name' => 'Paracetamol',
        'sku' => 'MED-RET-1',
        'classification' => 'otc',
        'is_vatable' => true,
        'sc_pwd_discountable' => true,
        'is_active' => true,
        'track_batch_expiry' => true,
    ]);
    ProductUnit::create(['product_id' => $this->medicine->id, 'unit_of_measure_id' => $this->piece->id, 'conversion_factor' => 1, 'price' => 5.00, 'is_base_unit' => true]);
    ProductUnit::create(['product_id' => $this->medicine->id, 'unit_of_measure_id' => $this->box->id, 'conversion_factor' => 20, 'price' => 90.00, 'is_base_unit' => false]);

    $this->batch = ProductBatch::create([
        'product_id' => $this->medicine->id,
        'batch_number' => 'LOT-RET-1',
        'expiry_date' => now()->addYear()->toDateString(),
        'received_date' => now()->toDateString(),
        'quantity_received' => 100,
        'quantity_remaining' => 100,
        'unit_cost' => 3.00,
        'status' => 'active',
    ]);

    // Simple-stock grocery: ₱30 / piece.
    $this->grocery = Product::create([
        'product_type' => 'grocery',
        'brand_name' => 'Soap',
        'sku' => 'GRO-RET-1',
        'classification' => 'general',
        'is_vatable' => true,
        'sc_pwd_discountable' => false,
        'is_active' => true,
        'track_batch_expiry' => false,
        'stock_quantity' => 50,
    ]);
    ProductUnit::create(['product_id' => $this->grocery->id, 'unit_of_measure_id' => $this->piece->id, 'conversion_factor' => 1, 'price' => 30.00, 'is_base_unit' => true]);
});

function posCheckout($test, array $items, float $paid, ?array $return = null)
{
    return $test->actingAs($test->cashier)->postJson('/cashier/pos/checkout', array_filter([
        'items' => $items,
        'payment_method' => 'cash',
        'paid_amount' => $paid,
        'return' => $return,
    ], fn ($v) => $v !== null));
}

/** Original sale: 4 medicine pieces (₱20) + 2 soaps (₱60) = ₱80. */
function makeOriginalSale($test): Transaction
{
    posCheckout($test, [
        ['product_id' => $test->medicine->id, 'unit_of_measure_id' => $test->piece->id, 'quantity' => 4],
        ['product_id' => $test->grocery->id, 'unit_of_measure_id' => $test->piece->id, 'quantity' => 2],
    ], 100)->assertOk();

    return Transaction::with('items')->latest('id')->first();
}

test('exchange credits returned items, restocks or wastes them, and charges only the difference', function () {
    $original = makeOriginalSale($this);
    $medLine = $original->items->firstWhere('product_id', $this->medicine->id);
    $soapLine = $original->items->firstWhere('product_id', $this->grocery->id);

    expect($this->batch->fresh()->quantity_remaining)->toBe(96)
        ->and($this->grocery->fresh()->stock_quantity)->toBe(48);

    $cashBefore = (float) $this->shift->fresh()->cash_sales_total;

    // Return 2 medicine pieces (restock, ₱10) + 1 soap (waste, ₱30) = ₱40 credit.
    // New cart: 1 box (₱90). Amount due ₱50, customer pays ₱100 -> change ₱50.
    $response = posCheckout($this, [
        ['product_id' => $this->medicine->id, 'unit_of_measure_id' => $this->box->id, 'quantity' => 1],
    ], 100, [
        'transaction_id' => $original->id,
        'reason' => 'Wrong item',
        'items' => [
            ['transaction_item_id' => $medLine->id, 'quantity' => 2, 'disposition' => 'restock'],
            ['transaction_item_id' => $soapLine->id, 'quantity' => 1, 'disposition' => 'waste'],
        ],
    ]);

    $response->assertOk();
    $exchange = Transaction::latest('id')->first();

    expect((float) $exchange->total_amount)->toBe(90.00)
        ->and((float) $exchange->return_credit_amount)->toBe(40.00)
        ->and((float) $exchange->change_amount)->toBe(50.00);

    $return = SalesReturn::with('items')->first();
    expect($return->original_transaction_id)->toBe($original->id)
        ->and($return->exchange_transaction_id)->toBe($exchange->id)
        ->and((float) $return->total_credit)->toBe(40.00)
        ->and($return->return_number)->toStartWith('RET-')
        ->and($response->json('transaction.exchange_return.return_number'))->toBe($return->return_number);

    // Medicine: 96 - 20 (box sold) + 2 (restocked) = 78. Soap stays at 48 (waste).
    expect($this->batch->fresh()->quantity_remaining)->toBe(78)
        ->and($this->grocery->fresh()->stock_quantity)->toBe(48)
        ->and(StockMovement::where('movement_type', 'return')->where('reference_id', $return->return_number)->count())->toBe(1);

    // Drawer only takes the ₱50 actually collected.
    expect((float) $this->shift->fresh()->cash_sales_total)->toBe($cashBefore + 50.00);
});

test('exchange is rejected when the new items cost less than the return credit', function () {
    $original = makeOriginalSale($this);
    $soapLine = $original->items->firstWhere('product_id', $this->grocery->id);

    // ₱60 credit, new cart only ₱5.
    posCheckout($this, [
        ['product_id' => $this->medicine->id, 'unit_of_measure_id' => $this->piece->id, 'quantity' => 1],
    ], 100, [
        'transaction_id' => $original->id,
        'items' => [['transaction_item_id' => $soapLine->id, 'quantity' => 2, 'disposition' => 'restock']],
    ])->assertStatus(422)->assertJsonFragment(['success' => false]);

    expect(SalesReturn::count())->toBe(0)
        ->and(Transaction::count())->toBe(1)
        ->and($this->grocery->fresh()->stock_quantity)->toBe(48);
});

test('cannot return more than was sold, including earlier returns', function () {
    $original = makeOriginalSale($this);
    $medLine = $original->items->firstWhere('product_id', $this->medicine->id);
    $box = ['product_id' => $this->medicine->id, 'unit_of_measure_id' => $this->box->id, 'quantity' => 1];

    // 5 of 4 sold -> rejected.
    posCheckout($this, [$box], 100, [
        'transaction_id' => $original->id,
        'items' => [['transaction_item_id' => $medLine->id, 'quantity' => 5, 'disposition' => 'restock']],
    ])->assertStatus(422);

    // Return 3, then only 1 is left.
    posCheckout($this, [$box], 100, [
        'transaction_id' => $original->id,
        'items' => [['transaction_item_id' => $medLine->id, 'quantity' => 3, 'disposition' => 'restock']],
    ])->assertOk();

    posCheckout($this, [$box], 100, [
        'transaction_id' => $original->id,
        'items' => [['transaction_item_id' => $medLine->id, 'quantity' => 2, 'disposition' => 'restock']],
    ])->assertStatus(422);

    expect(SalesReturn::count())->toBe(1);
});

test('history reports returned quantity per item', function () {
    $original = makeOriginalSale($this);
    $medLine = $original->items->firstWhere('product_id', $this->medicine->id);

    posCheckout($this, [
        ['product_id' => $this->medicine->id, 'unit_of_measure_id' => $this->box->id, 'quantity' => 1],
    ], 100, [
        'transaction_id' => $original->id,
        'items' => [['transaction_item_id' => $medLine->id, 'quantity' => 1, 'disposition' => 'restock']],
    ])->assertOk();

    $history = $this->actingAs($this->cashier)->getJson('/cashier/pos/transactions')->assertOk();
    $orig = collect($history->json('transactions'))->firstWhere('id', $original->id);
    $item = collect($orig['items'])->firstWhere('id', $medLine->id);

    expect((int) $item['returned_quantity'])->toBe(1);
});
