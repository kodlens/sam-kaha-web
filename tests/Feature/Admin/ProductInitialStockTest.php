<?php

use App\Models\Product;
use App\Models\ProductBatch;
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

    $this->admin = User::factory()->create([
        'role' => 'admin',
        'status' => 'active',
    ]);

    $this->uom = UnitOfMeasure::create([
        'name' => 'Piece',
        'short_code' => 'pc',
        'description' => 'Single piece',
        'is_active' => true,
    ]);
});

test('creating a simple-stock grocery item with initial_stock sets stock_quantity and logs movement', function () {
    $this->actingAs($this->admin)
        ->post('/admin/products', [
            'product_type' => 'grocery',
            'brand_name' => 'Safeguard White 135g',
            'dosage_strength' => '135g',
            'dosage_form' => 'Bar',
            'sku' => 'GRO-SAFE-135',
            'classification' => 'general',
            'is_vatable' => true,
            'sc_pwd_discountable' => false,
            'track_batch_expiry' => false,
            'reorder_level' => 15,
            'is_active' => true,
            'initial_stock' => 75,
            'units' => [
                [
                    'unit_of_measure_id' => $this->uom->id,
                    'conversion_factor' => 1,
                    'price' => 52.00,
                    'cost' => 38.50,
                    'is_base_unit' => true,
                ],
            ],
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $product = Product::where('sku', 'GRO-SAFE-135')->first();
    expect($product)->not->toBeNull()
        ->and((int) $product->stock_quantity)->toBe(75)
        ->and((bool) $product->track_batch_expiry)->toBeFalse();

    $movement = StockMovement::where('product_id', $product->id)->first();
    expect($movement)->not->toBeNull()
        ->and($movement->movement_type)->toBe('purchase_receiving')
        ->and((int) $movement->balance_before)->toBe(0)
        ->and((int) $movement->balance_after)->toBe(75);
});

test('creating a FEFO medicine with initial_stock creates opening batch and stock movement', function () {
    $expiryDate = now()->addYear()->toDateString();

    $this->actingAs($this->admin)
        ->post('/admin/products', [
            'product_type' => 'medicine',
            'brand_name' => 'Biogesic',
            'generic_name' => 'Paracetamol',
            'dosage_strength' => '500mg',
            'dosage_form' => 'Tablet',
            'sku' => 'MED-BIO-500',
            'classification' => 'otc',
            'is_vatable' => true,
            'sc_pwd_discountable' => true,
            'track_batch_expiry' => true,
            'reorder_level' => 30,
            'is_active' => true,
            'initial_stock' => 120,
            'initial_batch_number' => 'lot-2027a',
            'initial_expiry_date' => $expiryDate,
            'initial_supplier_name' => 'Unilab',
            'units' => [
                [
                    'unit_of_measure_id' => $this->uom->id,
                    'conversion_factor' => 1,
                    'price' => 5.50,
                    'cost' => 3.25,
                    'is_base_unit' => true,
                ],
            ],
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    $product = Product::where('sku', 'MED-BIO-500')->first();
    expect($product)->not->toBeNull();

    $batch = ProductBatch::where('product_id', $product->id)->first();
    expect($batch)->not->toBeNull()
        ->and($batch->batch_number)->toBe('LOT-2027A')
        ->and((int) $batch->quantity_remaining)->toBe(120)
        ->and((float) $batch->unit_cost)->toBe(3.25);

    $movement = StockMovement::where('product_id', $product->id)->first();
    expect($movement)->not->toBeNull()
        ->and($movement->product_batch_id)->toBe($batch->id)
        ->and((int) $movement->balance_after)->toBe(120);
});

test('creating a FEFO medicine with initial_stock > 0 requires a future expiry date', function () {
    $this->actingAs($this->admin)
        ->post('/admin/products', [
            'product_type' => 'medicine',
            'brand_name' => 'Amoxil',
            'generic_name' => 'Amoxicillin',
            'sku' => 'MED-AMOX-500',
            'classification' => 'prescription',
            'track_batch_expiry' => true,
            'reorder_level' => 20,
            'initial_stock' => 50,
            'initial_expiry_date' => '',
            'units' => [
                [
                    'unit_of_measure_id' => $this->uom->id,
                    'conversion_factor' => 1,
                    'price' => 12.00,
                    'cost' => 7.00,
                    'is_base_unit' => true,
                ],
            ],
        ])
        ->assertSessionHasErrors('initial_expiry_date');
});
