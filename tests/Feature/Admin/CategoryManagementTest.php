<?php

use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function () {
    $db = config('database.connections.'.config('database.default').'.database');
    if ($db !== ':memory:' && ! str_ends_with((string) $db, '_test')) {
        $this->fail("Refusing to run destructive tests against database '{$db}'.");
    }

    $this->admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
});

test('admin can create a product category', function () {
    $this->actingAs($this->admin)
        ->post('/admin/categories', [
            'name' => 'Vitamins & Supplements',
            'department' => 'medicine',
            'color' => 'amber',
            'description' => 'Daily multivitamins and minerals',
            'sort_order' => 1,
            'is_active' => true,
        ])
        ->assertRedirect();

    $cat = Category::where('name', 'Vitamins & Supplements')->first();
    expect($cat)->not->toBeNull()
        ->and($cat->department)->toBe('medicine')
        ->and($cat->slug)->toBe('vitamins-supplements');
});

test('renaming a category syncs the category label on linked products', function () {
    $category = Category::create([
        'name' => 'Pain Relief',
        'slug' => 'pain-relief',
        'department' => 'medicine',
        'color' => 'emerald',
        'sort_order' => 1,
        'is_active' => true,
    ]);

    $product = Product::create([
        'product_type' => 'medicine',
        'brand_name' => 'Biogesic',
        'generic_name' => 'Paracetamol',
        'category' => 'Pain Relief',
        'category_id' => $category->id,
        'sku' => 'BIO-TEST-CAT',
        'classification' => 'otc',
        'is_vatable' => true,
        'sc_pwd_discountable' => true,
        'is_active' => true,
    ]);

    $this->actingAs($this->admin)
        ->put("/admin/categories/{$category->id}", [
            'name' => 'Analgesic / Antipyretic',
            'department' => 'medicine',
            'color' => 'teal',
            'sort_order' => 1,
            'is_active' => true,
        ])
        ->assertRedirect();

    expect($product->fresh()->category)->toBe('Analgesic / Antipyretic');
});

test('category cannot be deleted while products are assigned to it', function () {
    $category = Category::create([
        'name' => 'Beverages',
        'slug' => 'beverages',
        'department' => 'grocery',
        'color' => 'sky',
        'sort_order' => 2,
        'is_active' => true,
    ]);

    Product::create([
        'product_type' => 'grocery',
        'brand_name' => 'Mineral Water',
        'category' => 'Beverages',
        'category_id' => $category->id,
        'sku' => 'WTR-500ML',
        'classification' => 'general',
        'is_vatable' => true,
        'sc_pwd_discountable' => false,
        'is_active' => true,
    ]);

    $this->actingAs($this->admin)
        ->delete("/admin/categories/{$category->id}")
        ->assertSessionHas('error');

    expect(Category::find($category->id))->not->toBeNull();
});
