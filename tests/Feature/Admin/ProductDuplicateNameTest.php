<?php

use App\Models\Product;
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
    $this->uom = UnitOfMeasure::create([
        'name' => 'Piece',
        'short_code' => 'pc',
        'description' => 'Single piece',
        'is_active' => true,
    ]);

    $this->payload = fn (array $overrides = []) => array_merge([
        'product_type' => 'medicine',
        'brand_name' => 'Biogesic',
        'generic_name' => 'Paracetamol',
        'dosage_strength' => '500mg',
        'dosage_form' => 'Tablet',
        'sku' => 'MED-BIO-'.uniqid(),
        'classification' => 'otc',
        'is_vatable' => true,
        'sc_pwd_discountable' => true,
        'track_batch_expiry' => true,
        'reorder_level' => 10,
        'is_active' => true,
        'units' => [[
            'unit_of_measure_id' => $this->uom->id,
            'conversion_factor' => 1,
            'price' => 5.00,
            'cost' => 3.00,
            'is_base_unit' => true,
        ]],
    ], $overrides);
});

test('adding a product with the same name, generic, strength and form is rejected', function () {
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)())
        ->assertSessionHasNoErrors();

    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)())
        ->assertSessionHasErrors('brand_name');

    expect(Product::count())->toBe(1);
});

test('duplicate check ignores letter case and extra spaces', function () {
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)())
        ->assertSessionHasNoErrors();

    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)([
        'brand_name' => '  BIOGESIC ',
        'generic_name' => 'paracetamol',
        'dosage_strength' => '500MG',
        'dosage_form' => ' tablet',
    ]))->assertSessionHasErrors('brand_name');

    expect(Product::count())->toBe(1);
});

test('same brand with a different strength is allowed', function () {
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)())
        ->assertSessionHasNoErrors();

    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)(['dosage_strength' => '250mg']))
        ->assertSessionHasNoErrors();

    expect(Product::count())->toBe(2);
});

test('grocery duplicate with blank generic name is rejected', function () {
    $grocery = [
        'product_type' => 'grocery',
        'brand_name' => 'Safeguard White',
        'generic_name' => null,
        'dosage_strength' => '135g',
        'dosage_form' => 'Bar',
        'classification' => 'general',
        'track_batch_expiry' => false,
        'sc_pwd_discountable' => false,
    ];

    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)($grocery))
        ->assertSessionHasNoErrors();

    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)(array_merge($grocery, ['generic_name' => ''])))
        ->assertSessionHasErrors('brand_name');
});

test('editing a product without changing its name does not flag itself as a duplicate', function () {
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)(['sku' => 'MED-BIO-1']))
        ->assertSessionHasNoErrors();
    $product = Product::firstOrFail();

    $this->actingAs($this->admin)
        ->put("/admin/products/{$product->id}", ($this->payload)(['sku' => 'MED-BIO-1', 'reorder_level' => 25]))
        ->assertSessionHasNoErrors();

    expect((int) $product->refresh()->reorder_level)->toBe(25);
});

test('a barcode already used by another product is rejected', function () {
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)(['barcode' => '4800016644306']))
        ->assertSessionHasNoErrors();

    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)([
        'dosage_strength' => '250mg',
        'barcode' => ' 4800016644306 ',
    ]))->assertSessionHasErrors('barcode');

    expect(Product::count())->toBe(1);
});

test('multiple products may have no barcode', function () {
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)(['barcode' => null]))
        ->assertSessionHasNoErrors();
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)(['dosage_strength' => '250mg', 'barcode' => '']))
        ->assertSessionHasNoErrors();
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)(['dosage_strength' => '125mg']))
        ->assertSessionHasNoErrors();

    expect(Product::count())->toBe(3);
});

test('editing a product keeps its own barcode without flagging a duplicate', function () {
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)(['sku' => 'MED-BC-1', 'barcode' => '4800016644306']))
        ->assertSessionHasNoErrors();
    $product = Product::firstOrFail();

    $this->actingAs($this->admin)
        ->put("/admin/products/{$product->id}", ($this->payload)(['sku' => 'MED-BC-1', 'barcode' => '4800016644306', 'reorder_level' => 30]))
        ->assertSessionHasNoErrors();
});

test('changing a barcode to one used by another product is rejected', function () {
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)(['sku' => 'MED-BC-A', 'barcode' => '111']))
        ->assertSessionHasNoErrors();
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)(['sku' => 'MED-BC-B', 'dosage_strength' => '250mg', 'barcode' => '222']))
        ->assertSessionHasNoErrors();
    $second = Product::where('sku', 'MED-BC-B')->firstOrFail();

    $this->actingAs($this->admin)
        ->put("/admin/products/{$second->id}", ($this->payload)(['sku' => 'MED-BC-B', 'dosage_strength' => '250mg', 'barcode' => '111']))
        ->assertSessionHasErrors('barcode');

    expect($second->refresh()->barcode)->toBe('222');
});

test('renaming a product to match another existing product is rejected', function () {
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)(['sku' => 'MED-BIO-500']))
        ->assertSessionHasNoErrors();
    $this->actingAs($this->admin)->post('/admin/products', ($this->payload)(['sku' => 'MED-BIO-250', 'dosage_strength' => '250mg']))
        ->assertSessionHasNoErrors();

    $second = Product::where('sku', 'MED-BIO-250')->firstOrFail();

    $this->actingAs($this->admin)
        ->put("/admin/products/{$second->id}", ($this->payload)(['sku' => 'MED-BIO-250', 'dosage_strength' => '500mg']))
        ->assertSessionHasErrors('brand_name');

    expect($second->refresh()->dosage_strength)->toBe('250mg');
});
