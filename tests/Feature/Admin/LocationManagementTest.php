<?php

use App\Models\Location;
use App\Models\Product;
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

    $this->makeProduct = function (array $overrides = []): Product {
        $product = Product::create(array_merge([
            'product_type' => 'grocery',
            'brand_name' => 'Test Item '.uniqid(),
            'sku' => 'SKU-'.uniqid(),
            'classification' => 'general',
            'is_vatable' => true,
            'sc_pwd_discountable' => false,
            'track_batch_expiry' => false,
            'stock_quantity' => 10,
            'reorder_level' => 1,
            'is_active' => true,
        ], $overrides));

        ProductUnit::create([
            'product_id' => $product->id,
            'unit_of_measure_id' => $this->uom->id,
            'conversion_factor' => 1,
            'price' => 10,
            'cost' => 5,
            'is_base_unit' => true,
        ]);

        return $product;
    };
});

test('admin can create, rename and deactivate a location', function () {
    $this->actingAs($this->admin)
        ->post('/admin/locations', ['name' => '  Shelf   A-3 ', 'description' => 'Left wall'])
        ->assertSessionHasNoErrors();

    $location = Location::firstOrFail();
    expect($location->name)->toBe('Shelf A-3');
    expect($location->is_active)->toBeTrue();

    $this->actingAs($this->admin)
        ->put("/admin/locations/{$location->id}", ['name' => 'Shelf A-4', 'is_active' => true])
        ->assertSessionHasNoErrors();
    expect($location->refresh()->name)->toBe('Shelf A-4');

    $this->actingAs($this->admin)->patch("/admin/locations/{$location->id}/toggle");
    expect($location->refresh()->is_active)->toBeFalse();
});

test('location names must be unique ignoring case and spaces', function () {
    Location::create(['name' => 'Shelf A-3']);

    $this->actingAs($this->admin)
        ->post('/admin/locations', ['name' => ' shelf a-3 '])
        ->assertSessionHasErrors('name');

    expect(Location::count())->toBe(1);
});

test('a location in use cannot be deleted but an empty one can', function () {
    $used = Location::create(['name' => 'Shelf B-1']);
    $empty = Location::create(['name' => 'Shelf B-2']);
    ($this->makeProduct)(['location_id' => $used->id]);

    $this->actingAs($this->admin)->delete("/admin/locations/{$used->id}");
    expect(Location::find($used->id))->not->toBeNull();

    $this->actingAs($this->admin)->delete("/admin/locations/{$empty->id}");
    expect(Location::find($empty->id))->toBeNull();
});

test('cashiers cannot manage locations', function () {
    // The role middleware redirects non-admins away instead of returning 403.
    $this->actingAs($this->cashier)
        ->post('/admin/locations', ['name' => 'Shelf Z'])
        ->assertRedirect();

    expect(Location::count())->toBe(0);
});

test('product can be saved with a location from the product master', function () {
    $location = Location::create(['name' => 'Rx Cabinet']);

    $this->actingAs($this->admin)->post('/admin/products', [
        'product_type' => 'medicine',
        'brand_name' => 'Biogesic',
        'generic_name' => 'Paracetamol',
        'dosage_strength' => '500mg',
        'dosage_form' => 'Tablet',
        'sku' => 'MED-LOC-1',
        'classification' => 'otc',
        'is_vatable' => true,
        'track_batch_expiry' => true,
        'reorder_level' => 10,
        'is_active' => true,
        'location_id' => $location->id,
        'units' => [[
            'unit_of_measure_id' => $this->uom->id,
            'conversion_factor' => 1,
            'price' => 5,
            'cost' => 3,
            'is_base_unit' => true,
        ]],
    ])->assertSessionHasNoErrors();

    expect(Product::where('sku', 'MED-LOC-1')->value('location_id'))->toBe($location->id);
});

test('pos search results include the shelf location', function () {
    $location = Location::create(['name' => 'Shelf C-2']);
    ($this->makeProduct)(['brand_name' => 'Biogesic Shelf Test', 'location_id' => $location->id]);

    $response = $this->actingAs($this->cashier)
        ->getJson('/cashier/pos/products?query=Biogesic')
        ->assertOk();

    $product = collect($response->json('products'))->firstWhere('brand_name', 'Biogesic Shelf Test');
    expect($product['location']['name'] ?? null)->toBe('Shelf C-2');
});

test('pos search can find items by shelf location name', function () {
    $location = Location::create(['name' => 'Refrigerator']);
    ($this->makeProduct)(['brand_name' => 'Insulin Pen', 'location_id' => $location->id]);
    ($this->makeProduct)(['brand_name' => 'Safeguard Soap']);

    $response = $this->actingAs($this->cashier)
        ->getJson('/cashier/pos/products?query=Refrigerator')
        ->assertOk();

    $names = collect($response->json('products'))->pluck('brand_name');
    expect($names)->toContain('Insulin Pen');
    expect($names)->not->toContain('Safeguard Soap');
});
