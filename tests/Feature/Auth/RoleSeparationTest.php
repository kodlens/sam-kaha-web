<?php

use App\Models\CashierShift;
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
});

it('redirects admin away from cashier POS without creating any ADMIN-TERM shift drawer', function () {
    $this->actingAs($this->admin)
        ->get('/cashier/pos')
        ->assertRedirect(route('admin.dashboard'));

    expect(CashierShift::count())->toBe(0);
});

it('redirects cashier away from admin routes back to POS', function () {
    $this->actingAs($this->cashier)
        ->get('/admin/dashboard')
        ->assertRedirect(route('cashier.pos'));

    $this->actingAs($this->cashier)
        ->get('/admin/products')
        ->assertRedirect(route('cashier.pos'));
});

it('blocks cross-role JSON API calls with 403', function () {
    $this->actingAs($this->admin)
        ->getJson('/cashier/pos/products')
        ->assertForbidden();
});
