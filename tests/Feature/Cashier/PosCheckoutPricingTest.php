<?php

use App\Models\CashierShift;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\ProductUnit;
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

    CashierShift::create([
        'cashier_id' => $this->cashier->id,
        'opening_float' => 1000,
        'expected_cash' => 1000,
        'status' => 'open',
        'opened_at' => now(),
    ]);

    $this->piece = UnitOfMeasure::create(['name' => 'Piece', 'short_code' => 'pc']);
    $this->box = UnitOfMeasure::create(['name' => 'Box', 'short_code' => 'box']);

    $this->product = Product::create([
        'product_type' => 'medicine',
        'brand_name' => 'Biogesic',
        'generic_name' => 'Paracetamol',
        'sku' => 'MED-TEST-1',
        'classification' => 'otc',
        'is_vatable' => true,
        'sc_pwd_discountable' => true,
        'is_active' => true,
    ]);

    ProductUnit::create([
        'product_id' => $this->product->id,
        'unit_of_measure_id' => $this->piece->id,
        'conversion_factor' => 1,
        'price' => 5.00,
        'is_base_unit' => true,
    ]);

    ProductUnit::create([
        'product_id' => $this->product->id,
        'unit_of_measure_id' => $this->box->id,
        'conversion_factor' => 20,
        'price' => 90.00,
        'is_base_unit' => false,
    ]);

    $this->batch = ProductBatch::create([
        'product_id' => $this->product->id,
        'batch_number' => 'LOT-TEST-1',
        'expiry_date' => now()->addYear()->toDateString(),
        'received_date' => now()->toDateString(),
        'quantity_received' => 100,
        'quantity_remaining' => 100,
        'unit_cost' => 3.00,
        'status' => 'active',
    ]);
});

function checkout($test, array $items, float $paid = 1000)
{
    return $test->actingAs($test->cashier)->postJson('/cashier/pos/checkout', [
        'items' => $items,
        'payment_method' => 'cash',
        'paid_amount' => $paid,
    ]);
}

test('checkout ignores a tampered unit price and uses the database price', function () {
    $response = checkout($this, [[
        'product_id' => $this->product->id,
        'unit_of_measure_id' => $this->box->id,
        'conversion_factor' => 20,
        'quantity' => 2,
        'unit_price' => 0.01, // tampered
    ]]);

    $response->assertOk();

    $transaction = Transaction::with('items')->latest('id')->first();
    expect((float) $transaction->subtotal)->toBe(180.00)
        ->and((float) $transaction->items->first()->unit_price)->toBe(90.00);
});

test('checkout ignores a tampered conversion factor when deducting stock', function () {
    checkout($this, [[
        'product_id' => $this->product->id,
        'unit_of_measure_id' => $this->box->id,
        'conversion_factor' => 1, // tampered: a box is really 20 pieces
        'quantity' => 1,
        'unit_price' => 90.00,
    ]])->assertOk();

    expect($this->batch->fresh()->quantity_remaining)->toBe(80);
});

test('checkout still works when the client omits price and conversion factor', function () {
    checkout($this, [[
        'product_id' => $this->product->id,
        'unit_of_measure_id' => $this->piece->id,
        'quantity' => 3,
    ]])->assertOk();

    expect((float) Transaction::latest('id')->first()->subtotal)->toBe(15.00)
        ->and($this->batch->fresh()->quantity_remaining)->toBe(97);
});

test('checkout rejects a packaging unit the product is not sold in', function () {
    $bottle = UnitOfMeasure::create(['name' => 'Bottle', 'short_code' => 'btl']);

    checkout($this, [[
        'product_id' => $this->product->id,
        'unit_of_measure_id' => $bottle->id,
        'quantity' => 1,
    ]])->assertStatus(422);

    expect(Transaction::count())->toBe(0)
        ->and($this->batch->fresh()->quantity_remaining)->toBe(100);
});

test('stock check combines box and piece lines of the same product', function () {
    // 5 boxes (100 pcs) + 1 piece = 101 pcs > 100 available
    checkout($this, [
        ['product_id' => $this->product->id, 'unit_of_measure_id' => $this->box->id, 'quantity' => 5],
        ['product_id' => $this->product->id, 'unit_of_measure_id' => $this->piece->id, 'quantity' => 1],
    ])->assertStatus(422);

    expect($this->batch->fresh()->quantity_remaining)->toBe(100);
});

test('checkout applies fixed peso and percentage per-product discounts accurately', function () {
    // Line 1: 1 box @ 90.00 with 10% discount => 9.00 discount, 81.00 net
    // Line 2: 4 pcs @ 5.00 = 20.00 with ₱5.00 fixed discount => 5.00 discount, 15.00 net
    // Gross = 110.00, Total Discount = 14.00, Total Net = 96.00
    checkout($this, [
        [
            'product_id' => $this->product->id,
            'unit_of_measure_id' => $this->box->id,
            'quantity' => 1,
            'discount_type' => 'percent',
            'discount_value' => 10,
        ],
        [
            'product_id' => $this->product->id,
            'unit_of_measure_id' => $this->piece->id,
            'quantity' => 4,
            'discount_type' => 'fixed',
            'discount_value' => 5,
        ],
    ], 100)->assertOk();

    $transaction = Transaction::with('items')->latest('id')->first();
    expect((float) $transaction->subtotal)->toBe(110.00)
        ->and((float) $transaction->discount_amount)->toBe(14.00)
        ->and((float) $transaction->total_amount)->toBe(96.00)
        ->and((float) $transaction->change_amount)->toBe(4.00);

    $boxItem = $transaction->items->firstWhere('unit_of_measure_id', $this->box->id);
    $pcItem = $transaction->items->firstWhere('unit_of_measure_id', $this->piece->id);

    expect((float) $boxItem->discount_amount)->toBe(9.00)
        ->and((float) $boxItem->total_amount)->toBe(81.00)
        ->and((float) $pcItem->discount_amount)->toBe(5.00)
        ->and((float) $pcItem->total_amount)->toBe(15.00);
});

test('checkout rejects per-product discount exceeding 100 percent or line subtotal', function () {
    checkout($this, [[
        'product_id' => $this->product->id,
        'unit_of_measure_id' => $this->piece->id,
        'quantity' => 2, // subtotal = 10.00
        'discount_type' => 'fixed',
        'discount_value' => 15.00,
    ]])->assertStatus(422);

    checkout($this, [[
        'product_id' => $this->product->id,
        'unit_of_measure_id' => $this->piece->id,
        'quantity' => 2,
        'discount_type' => 'percent',
        'discount_value' => 120,
    ]])->assertStatus(422);

    expect(Transaction::count())->toBe(0);
});

test('gcash checkout works without a reference and stays out of drawer cash', function () {
    $this->actingAs($this->cashier)->postJson('/cashier/pos/checkout', [
        'items' => [[
            'product_id' => $this->product->id,
            'unit_of_measure_id' => $this->box->id,
            'quantity' => 1,
        ]],
        'payment_method' => 'gcash',
        'paid_amount' => 90,
    ])->assertOk();

    $transaction = Transaction::latest('id')->first();
    expect($transaction->payment_method)->toBe('gcash')
        ->and($transaction->payment_reference)->toBeNull();

    $shift = CashierShift::where('cashier_id', $this->cashier->id)->first();
    expect((float) $shift->non_cash_sales_total)->toBe(90.00)
        ->and((float) $shift->cash_sales_total)->toBe(0.00)
        ->and((float) $shift->expected_cash)->toBe(1000.00)
        ->and($shift->current_drawer_cash)->toBe(1000.00);

    // Still counted in the day's sales, split out as cashless
    $this->actingAs($this->cashier)->getJson('/cashier/pos/transactions')
        ->assertOk()
        ->assertJsonPath('summary.count', 1)
        ->assertJsonPath('summary.cash', 0.0)
        ->assertJsonPath('summary.cashless', 90.0);

    $this->actingAs($this->cashier)->getJson('/cashier/pos/sales-report')
        ->assertOk()
        ->assertJsonPath('summary.cash_total', 0.0)
        ->assertJsonPath('summary.cashless_total', 90.0);
});
