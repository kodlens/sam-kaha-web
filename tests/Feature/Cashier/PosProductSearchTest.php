<?php

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\ProductUnit;
use App\Models\UnitOfMeasure;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function () {
    $db = config('database.connections.'.config('database.default').'.database');
    if ($db !== ':memory:' && ! str_ends_with((string) $db, '_test')) {
        $this->fail("Refusing to run destructive tests against database '{$db}'.");
    }

    $this->cashier = User::factory()->create(['role' => 'cashier', 'status' => 'active']);
    $this->piece = UnitOfMeasure::create(['name' => 'Piece', 'short_code' => 'pc']);
    $this->box = UnitOfMeasure::create(['name' => 'Box', 'short_code' => 'box']);

    $this->medCategory = Category::create([
        'name' => 'Analgesic',
        'slug' => 'analgesic',
        'department' => 'medicine',
        'color' => 'emerald',
        'sort_order' => 1,
        'is_active' => true,
    ]);

    $this->product = Product::create([
        'product_type' => 'medicine',
        'brand_name' => 'Biogesic',
        'generic_name' => 'Paracetamol',
        'category' => 'Analgesic',
        'category_id' => $this->medCategory->id,
        'sku' => 'BIO-500',
        'barcode' => '4800016644109',
        'classification' => 'otc',
        'is_vatable' => true,
        'sc_pwd_discountable' => true,
        'is_active' => true,
    ]);

    ProductUnit::create([
        'product_id' => $this->product->id,
        'unit_of_measure_id' => $this->piece->id,
        'conversion_factor' => 1,
        'price' => 8.50,
        'is_base_unit' => true,
    ]);

    ProductUnit::create([
        'product_id' => $this->product->id,
        'unit_of_measure_id' => $this->box->id,
        'conversion_factor' => 100,
        'price' => 750.00,
        'barcode' => '4800016644199',
        'is_base_unit' => false,
    ]);

    $this->batch = ProductBatch::create([
        'product_id' => $this->product->id,
        'batch_number' => 'LOT-LIVE-1',
        'expiry_date' => now()->addYear()->toDateString(),
        'received_date' => now()->toDateString(),
        'quantity_received' => 45,
        'quantity_remaining' => 45,
        'unit_cost' => 5.00,
        'status' => 'active',
    ]);
});

test('pos search returns real-time stock and reflects live inventory changes immediately', function () {
    $first = $this->actingAs($this->cashier)
        ->getJson('/cashier/pos/products?query=biogesic&mode=enter')
        ->assertOk();

    expect($first->json('barcode_match'))->toBeNull()
        ->and($first->json('products'))->toHaveCount(1)
        ->and($first->json('products.0.total_stock_base'))->toBe(45);

    // Simulate another terminal or admin changing batch stock
    $this->batch->update(['quantity_remaining' => 12]);

    $second = $this->actingAs($this->cashier)
        ->getJson('/cashier/pos/products?query=biogesic&mode=enter')
        ->assertOk();

    expect($second->json('products.0.total_stock_base'))->toBe(12);
});

test('pos search excludes expired and quarantined batch quantities from live stock', function () {
    ProductBatch::create([
        'product_id' => $this->product->id,
        'batch_number' => 'LOT-EXPIRED',
        'expiry_date' => now()->subDay()->toDateString(),
        'received_date' => now()->subYear()->toDateString(),
        'quantity_received' => 50,
        'quantity_remaining' => 50,
        'unit_cost' => 5.00,
        'status' => 'active',
    ]);

    ProductBatch::create([
        'product_id' => $this->product->id,
        'batch_number' => 'LOT-QUARANTINED',
        'expiry_date' => now()->addYear()->toDateString(),
        'received_date' => now()->toDateString(),
        'quantity_received' => 30,
        'quantity_remaining' => 30,
        'unit_cost' => 5.00,
        'status' => 'quarantined',
    ]);

    $res = $this->actingAs($this->cashier)
        ->getJson('/cashier/pos/products?query=Paracetamol&mode=enter')
        ->assertOk();

    expect($res->json('products.0.total_stock_base'))->toBe(45);
});

test('scanning an exact unit barcode returns barcode_match with that unit and live stock', function () {
    $res = $this->actingAs($this->cashier)
        ->getJson('/cashier/pos/products?query=4800016644199&department=grocery&mode=enter')
        ->assertOk();

    expect($res->json('barcode_match'))->not->toBeNull()
        ->and($res->json('barcode_match.product.id'))->toBe($this->product->id)
        ->and($res->json('barcode_match.unit_of_measure_id'))->toBe($this->box->id)
        ->and($res->json('barcode_match.product.total_stock_base'))->toBe(45);
});
