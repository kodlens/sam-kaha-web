<?php

use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\ProductUnit;
use App\Models\UnitOfMeasure;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function () {
    $db = config('database.connections.'.config('database.default').'.database');
    if ($db !== ':memory:' && ! str_ends_with((string) $db, '_test')) {
        $this->fail("Refusing to run destructive tests against database '{$db}'.");
    }

    $this->admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
    $this->uom = UnitOfMeasure::create([
        'name' => 'Piece',
        'short_code' => 'pc',
        'is_active' => true,
    ]);
});

it('renders the dedicated inventory valuation, low-stock, and expiry report for admins', function () {
    $med = Product::create([
        'product_type' => 'medicine',
        'brand_name' => 'Biogesic',
        'generic_name' => 'Paracetamol',
        'dosage_strength' => '500mg',
        'sku' => 'MED-BIO-500',
        'classification' => 'otc',
        'track_batch_expiry' => true,
        'stock_quantity' => 0,
        'reorder_level' => 50,
        'is_active' => true,
    ]);

    ProductUnit::create([
        'product_id' => $med->id,
        'unit_of_measure_id' => $this->uom->id,
        'conversion_factor' => 1,
        'price' => 5.00,
        'cost' => 3.00,
        'is_base_unit' => true,
    ]);

    ProductBatch::create([
        'product_id' => $med->id,
        'batch_number' => 'LOT-EXP-01',
        'expiry_date' => now()->addDays(20)->toDateString(),
        'quantity_received' => 30,
        'quantity_remaining' => 30,
        'unit_cost' => 3.00,
        'status' => 'near_expiry',
    ]);

    $this->actingAs($this->admin)
        ->get('/admin/inventory-reports')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/inventory-reports/index')
            ->where('summary.total_skus', 1)
            ->where('summary.total_units_on_hand', 30)
            ->where('summary.total_cost_value', 90)
            ->where('summary.total_retail_value', 150)
            ->where('summary.low_stock_count', 1)
            ->where('summary.expiring_soon_count', 1)
        );
});

it('exports a valid A4 PDF inventory report', function () {
    $response = $this->actingAs($this->admin)
        ->get('/admin/inventory-reports/pdf?download=0');

    $response->assertOk();
    expect($response->headers->get('content-type'))->toContain('application/pdf');
    expect(str_starts_with((string) $response->getContent(), '%PDF-'))->toBeTrue();
});
