<?php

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

    $this->admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
    $this->cashier = User::factory()->create(['role' => 'cashier', 'status' => 'active']);
    $this->uom = UnitOfMeasure::create(['name' => 'Piece', 'short_code' => 'pc', 'is_active' => true]);

    $this->medicine = Product::create([
        'product_type' => 'medicine',
        'brand_name' => 'Biogesic',
        'generic_name' => 'Paracetamol',
        'dosage_strength' => '500mg',
        'sku' => 'MED-QS-1',
        'classification' => 'otc',
        'is_vatable' => true,
        'sc_pwd_discountable' => true,
        'track_batch_expiry' => true,
        'reorder_level' => 10,
        'is_active' => true,
    ]);
    ProductUnit::create([
        'product_id' => $this->medicine->id,
        'unit_of_measure_id' => $this->uom->id,
        'conversion_factor' => 1,
        'price' => 5,
        'cost' => 3,
        'is_base_unit' => true,
    ]);
});

test('admin can list a product batches for the quick adjust modal, excluding fully depleted ones', function () {
    $active = ProductBatch::create([
        'product_id' => $this->medicine->id,
        'batch_number' => 'LOT-A',
        'expiry_date' => now()->addYear()->toDateString(),
        'received_date' => now()->toDateString(),
        'quantity_received' => 100,
        'quantity_remaining' => 80,
        'unit_cost' => 3,
        'status' => 'active',
    ]);
    ProductBatch::create([
        'product_id' => $this->medicine->id,
        'batch_number' => 'LOT-OLD',
        'expiry_date' => now()->addMonths(6)->toDateString(),
        'received_date' => now()->subMonth()->toDateString(),
        'quantity_received' => 50,
        'quantity_remaining' => 0,
        'unit_cost' => 3,
        'status' => 'depleted',
    ]);

    $response = $this->actingAs($this->admin)
        ->getJson("/admin/products/{$this->medicine->id}/batches")
        ->assertOk();

    $numbers = collect($response->json('batches'))->pluck('batch_number');
    expect($numbers->all())->toBe(['LOT-A']);
    expect($response->json('batches.0.id'))->toBe($active->id);
});

test('cashiers cannot read the admin batch list', function () {
    $this->actingAs($this->cashier)
        ->getJson("/admin/products/{$this->medicine->id}/batches")
        ->assertForbidden();
});

test('receive batch from the product masterlist creates the batch and adds stock', function () {
    $this->actingAs($this->admin)
        ->post('/admin/batches', [
            'product_id' => $this->medicine->id,
            'batch_number' => 'bg24a118',
            'expiry_date' => now()->addYear()->toDateString(),
            'received_date' => now()->toDateString(),
            'quantity_received' => 120,
            'unit_cost' => 3.25,
        ])
        ->assertSessionHasNoErrors();

    $batch = ProductBatch::where('product_id', $this->medicine->id)->firstOrFail();
    expect($batch->batch_number)->toBe('BG24A118');
    expect((int) $batch->quantity_remaining)->toBe(120);
});

test('a blank lot number is auto-generated as LOT-YYYY-NNN and increments', function () {
    $post = fn () => $this->actingAs($this->admin)->post('/admin/batches', [
        'product_id' => $this->medicine->id,
        'batch_number' => '',
        'expiry_date' => now()->addYear()->toDateString(),
        'quantity_received' => 10,
        'unit_cost' => 3,
    ])->assertSessionHasNoErrors();

    $post();
    $post();

    $prefix = 'LOT-' . now()->format('Y') . '-';
    $numbers = ProductBatch::where('product_id', $this->medicine->id)->orderBy('id')->pluck('batch_number')->all();

    expect($numbers)->toBe([$prefix . '001', $prefix . '002']);
});

test('auto lot numbers continue after existing LOT numbers from any product', function () {
    $other = Product::create([
        'product_type' => 'medicine',
        'brand_name' => 'Neozep',
        'generic_name' => 'Phenylephrine',
        'sku' => 'MED-QS-2',
        'classification' => 'otc',
        'is_vatable' => true,
        'track_batch_expiry' => true,
        'reorder_level' => 5,
        'is_active' => true,
    ]);
    $year = now()->format('Y');
    ProductBatch::create([
        'product_id' => $other->id,
        'batch_number' => "LOT-{$year}-417",   // e.g. from the old random generator
        'expiry_date' => now()->addYear()->toDateString(),
        'received_date' => now()->toDateString(),
        'quantity_received' => 5,
        'quantity_remaining' => 5,
        'unit_cost' => 1,
        'status' => 'active',
    ]);

    $this->actingAs($this->admin)->post('/admin/batches', [
        'product_id' => $this->medicine->id,
        'batch_number' => '',
        'expiry_date' => now()->addYear()->toDateString(),
        'quantity_received' => 10,
        'unit_cost' => 3,
    ])->assertSessionHasNoErrors();

    expect(ProductBatch::where('product_id', $this->medicine->id)->value('batch_number'))->toBe("LOT-{$year}-418");
});

test('a manually entered lot number is kept as typed (uppercased)', function () {
    $this->actingAs($this->admin)->post('/admin/batches', [
        'product_id' => $this->medicine->id,
        'batch_number' => ' lot-77x ',
        'expiry_date' => now()->addYear()->toDateString(),
        'quantity_received' => 10,
        'unit_cost' => 3,
    ])->assertSessionHasNoErrors();

    expect(ProductBatch::where('product_id', $this->medicine->id)->value('batch_number'))->toBe('LOT-77X');
});

test('adjusting a batch from the product masterlist updates its remaining quantity', function () {
    $batch = ProductBatch::create([
        'product_id' => $this->medicine->id,
        'batch_number' => 'LOT-B',
        'expiry_date' => now()->addYear()->toDateString(),
        'received_date' => now()->toDateString(),
        'quantity_received' => 100,
        'quantity_remaining' => 100,
        'unit_cost' => 3,
        'status' => 'active',
    ]);

    $this->actingAs($this->admin)
        ->post("/admin/batches/{$batch->id}/adjust", [
            'quantity_remaining' => 95,
            'reason' => 'Damaged / broken',
        ])
        ->assertSessionHasNoErrors();

    expect((int) $batch->refresh()->quantity_remaining)->toBe(95);
});
