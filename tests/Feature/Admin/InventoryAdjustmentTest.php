<?php

use App\Models\CashierShift;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\ProductUnit;
use App\Models\StockMovement;
use App\Models\UnitOfMeasure;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function () {
    $db = config('database.connections.'.config('database.default').'.database');
    if ($db !== ':memory:' && ! str_ends_with((string) $db, '_test')) {
        $this->fail("Refusing to run destructive tests against database '{$db}'.");
    }

    $this->admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
    $this->cashier = User::factory()->create(['role' => 'cashier', 'status' => 'active']);

    CashierShift::create([
        'cashier_id' => $this->cashier->id,
        'opening_float' => 1000,
        'expected_cash' => 1000,
        'status' => 'open',
        'opened_at' => now(),
    ]);

    $this->bar = UnitOfMeasure::create(['name' => 'Bar', 'short_code' => 'bar']);
    $this->pack = UnitOfMeasure::create(['name' => 'Pack', 'short_code' => 'pck']);
    $this->piece = UnitOfMeasure::create(['name' => 'Piece', 'short_code' => 'pc']);

    // Standard grocery item (track_batch_expiry = false)
    $this->grocery = Product::create([
        'product_type' => 'grocery',
        'brand_name' => 'Safeguard Soap',
        'sku' => 'SAF-BAR-135',
        'classification' => 'general',
        'is_vatable' => true,
        'sc_pwd_discountable' => false,
        'track_batch_expiry' => false,
        'stock_quantity' => 10,
        'is_active' => true,
    ]);

    ProductUnit::create([
        'product_id' => $this->grocery->id,
        'unit_of_measure_id' => $this->bar->id,
        'conversion_factor' => 1,
        'price' => 50.00,
        'is_base_unit' => true,
    ]);

    ProductUnit::create([
        'product_id' => $this->grocery->id,
        'unit_of_measure_id' => $this->pack->id,
        'conversion_factor' => 3,
        'price' => 145.00,
        'is_base_unit' => false,
    ]);

    // Medicine item (track_batch_expiry = true — FEFO protected)
    $this->medicine = Product::create([
        'product_type' => 'medicine',
        'brand_name' => 'Biogesic',
        'generic_name' => 'Paracetamol',
        'sku' => 'BIO-FEFO-1',
        'classification' => 'otc',
        'is_vatable' => true,
        'sc_pwd_discountable' => true,
        'track_batch_expiry' => true,
        'stock_quantity' => 0,
        'is_active' => true,
    ]);

    ProductUnit::create([
        'product_id' => $this->medicine->id,
        'unit_of_measure_id' => $this->piece->id,
        'conversion_factor' => 1,
        'price' => 8.50,
        'is_base_unit' => true,
    ]);

    ProductBatch::create([
        'product_id' => $this->medicine->id,
        'batch_number' => 'LOT-MED-1',
        'expiry_date' => now()->addYear()->toDateString(),
        'received_date' => now()->toDateString(),
        'quantity_received' => 30,
        'quantity_remaining' => 30,
        'unit_cost' => 5.00,
        'status' => 'active',
    ]);
});

test('stock-in on grocery converts packaging units and logs a StockMovement transaction', function () {
    // 4 packs * 3 bars = +12 bars -> 10 + 12 = 22
    $this->actingAs($this->admin)
        ->post('/admin/inventory-adjustments', [
            'product_id' => $this->grocery->id,
            'transaction_mode' => 'purchase_receiving',
            'unit_of_measure_id' => $this->pack->id,
            'quantity' => 4,
            'reference_note' => 'DR-9910',
            'notes' => 'Weekly grocery delivery',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    expect($this->grocery->fresh()->stock_quantity)->toBe(22);

    $mov = StockMovement::where('product_id', $this->grocery->id)->latest('id')->first();
    expect($mov)->not->toBeNull()
        ->and($mov->movement_type)->toBe('purchase_receiving')
        ->and((int) $mov->quantity)->toBe(4)
        ->and((int) $mov->quantity_in_base_units)->toBe(12)
        ->and((int) $mov->balance_before)->toBe(10)
        ->and((int) $mov->balance_after)->toBe(22)
        ->and($mov->reference_id)->toStartWith('RCV-');
});

test('stock-out rejects deducting more than current stock and logs valid deductions', function () {
    $this->actingAs($this->admin)
        ->post('/admin/inventory-adjustments', [
            'product_id' => $this->grocery->id,
            'transaction_mode' => 'adjustment_out',
            'unit_of_measure_id' => $this->bar->id,
            'quantity' => 25, // > 10 in stock
            'notes' => 'Damaged bars',
        ])
        ->assertSessionHasErrors('quantity');

    expect($this->grocery->fresh()->stock_quantity)->toBe(10);

    $this->actingAs($this->admin)
        ->post('/admin/inventory-adjustments', [
            'product_id' => $this->grocery->id,
            'transaction_mode' => 'adjustment_out',
            'unit_of_measure_id' => $this->bar->id,
            'quantity' => 3,
            'notes' => 'Damaged wrapper',
        ])
        ->assertSessionHasNoErrors();

    expect($this->grocery->fresh()->stock_quantity)->toBe(7);
});

test('physical count reconciles variance automatically into adjustment_in or adjustment_out', function () {
    $this->actingAs($this->admin)
        ->post('/admin/inventory-adjustments', [
            'product_id' => $this->grocery->id,
            'transaction_mode' => 'physical_count',
            'unit_of_measure_id' => $this->bar->id,
            'quantity' => 6, // 10 -> 6 (-4)
            'notes' => 'Month-end shelf count',
        ])
        ->assertSessionHasNoErrors();

    $mov = StockMovement::where('product_id', $this->grocery->id)->latest('id')->first();
    expect($this->grocery->fresh()->stock_quantity)->toBe(6)
        ->and($mov->movement_type)->toBe('adjustment_out')
        ->and((int) $mov->quantity_in_base_units)->toBe(-4);
});

test('simple stock adjustment rejects FEFO-tracked medicines so FEFO lots stay protected', function () {
    $this->actingAs($this->admin)
        ->post('/admin/inventory-adjustments', [
            'product_id' => $this->medicine->id,
            'transaction_mode' => 'purchase_receiving',
            'unit_of_measure_id' => $this->piece->id,
            'quantity' => 50,
            'notes' => 'Should be blocked',
        ])
        ->assertSessionHasErrors('product_id');

    expect(StockMovement::where('product_id', $this->medicine->id)->count())->toBe(0);
});

test('cashier pos sells simple-stock groceries without batches and logs a sale movement', function () {
    $this->actingAs($this->cashier)
        ->postJson('/cashier/pos/checkout', [
            'items' => [
                [
                    'product_id' => $this->grocery->id,
                    'unit_of_measure_id' => $this->pack->id, // 1 pack = 3 bars
                    'quantity' => 2, // 6 bars total, ₱290
                ],
            ],
            'payment_method' => 'cash',
            'paid_amount' => 300,
        ])
        ->assertOk();

    expect($this->grocery->fresh()->stock_quantity)->toBe(4);

    $mov = StockMovement::where('product_id', $this->grocery->id)->where('movement_type', 'sale')->first();
    expect($mov)->not->toBeNull()
        ->and((int) $mov->balance_before)->toBe(10)
        ->and((int) $mov->balance_after)->toBe(4)
        ->and($mov->product_batch_id)->toBeNull();
});
