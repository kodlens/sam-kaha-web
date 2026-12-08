<?php

use App\Models\HeldCart;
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

    $this->product = Product::create([
        'product_type' => 'medicine',
        'brand_name' => 'Biogesic',
        'generic_name' => 'Paracetamol',
        'sku' => 'BIO-HOLD-1',
        'classification' => 'otc',
        'is_vatable' => true,
        'sc_pwd_discountable' => true,
        'is_active' => true,
    ]);

    $this->productUnit = ProductUnit::create([
        'product_id' => $this->product->id,
        'unit_of_measure_id' => $this->piece->id,
        'conversion_factor' => 1,
        'price' => 10.00,
        'is_base_unit' => true,
    ]);

    $this->batch = ProductBatch::create([
        'product_id' => $this->product->id,
        'batch_number' => 'LOT-HOLD-1',
        'expiry_date' => now()->addYear()->toDateString(),
        'received_date' => now()->toDateString(),
        'quantity_received' => 5,
        'quantity_remaining' => 5,
        'unit_cost' => 6.00,
        'status' => 'active',
    ]);
});

test('recalling an old held cart re-hydrates live prices, caps to remaining stock, and deletes the held record', function () {
    // Simulate an old held cart with stringified numbers, stale price (8.50 vs current 10.00),
    // and requested quantity (8) higher than current stock (5).
    $held = HeldCart::create([
        'cashier_id' => $this->cashier->id,
        'cart_reference' => 'Waiting Customer',
        'cart_data' => [
            [
                'product_id' => (string) $this->product->id,
                'unit_of_measure_id' => (string) $this->piece->id,
                'quantity' => '8',
                'unit_price' => '8.50',
                'subtotal' => '68.00',
                'discount_type' => 'fixed',
                'discount_value' => '60.00',
            ],
        ],
    ]);

    $res = $this->actingAs($this->cashier)
        ->postJson("/cashier/pos/held-cart/{$held->id}/recall")
        ->assertOk();

    expect($res->json('success'))->toBeTrue()
        ->and($res->json('items'))->toHaveCount(1)
        ->and($res->json('items.0.quantity'))->toBe(5)
        ->and((float) $res->json('items.0.unit_price'))->toBe(10.00)
        ->and((float) $res->json('items.0.subtotal'))->toBe(50.00)
        ->and($res->json('items.0.discount_type'))->toBe('fixed')
        ->and((float) $res->json('items.0.discount_value'))->toBe(50.00)
        ->and($res->json('items.0.product.total_stock_base'))->toBe(5)
        ->and($res->json('warnings'))->not->toBeEmpty()
        ->and(HeldCart::find($held->id))->toBeNull();
});

test('deleting a held cart via Inertia redirects instead of returning plain JSON', function () {
    $held = HeldCart::create([
        'cashier_id' => $this->cashier->id,
        'cart_reference' => 'Abandoned Cart',
        'cart_data' => [['product_id' => $this->product->id, 'unit_of_measure_id' => $this->piece->id, 'quantity' => 1]],
    ]);

    $this->actingAs($this->cashier)
        ->from('/cashier/pos')
        ->withHeader('X-Inertia', 'true')
        ->delete("/cashier/pos/held-cart/{$held->id}")
        ->assertRedirect('/cashier/pos');

    expect(HeldCart::find($held->id))->toBeNull();
});
