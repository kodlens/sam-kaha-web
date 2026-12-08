<?php

use App\Models\CashierShift;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;

uses(RefreshDatabase::class);

beforeEach(function () {
    $db = config('database.connections.'.config('database.default').'.database');
    if ($db !== ':memory:' && ! str_ends_with((string) $db, '_test')) {
        $this->fail("Refusing to run destructive tests against database '{$db}'.");
    }

    $this->admin = User::factory()->create([
        'fname' => 'Juan',
        'lname' => 'Admin',
        'name' => 'Juan Admin',
        'role' => 'admin',
        'status' => 'active',
        'pin' => '1234',
    ]);
});

test('admin can view staff index and create a cashier with a 4-character password', function () {
    $this->actingAs($this->admin)
        ->get('/admin/staff')
        ->assertOk();

    $this->actingAs($this->admin)
        ->post('/admin/staff', [
            'fname' => 'Maria',
            'mname' => 'Santos',
            'lname' => 'Reyes',
            'sex' => 'female',
            'email' => 'maria@pharmacy.local',
            'phone' => '09171112222',
            'role' => 'cashier',
            'status' => 'active',
            'pin' => '4321',
            'password' => '4567',
            'password_confirmation' => '4567',
        ])
        ->assertRedirect();

    $cashier = User::where('email', 'maria@pharmacy.local')->first();
    expect($cashier)->not->toBeNull()
        ->and($cashier->role)->toBe('cashier')
        ->and($cashier->status)->toBe('active')
        ->and($cashier->email_verified_at)->not->toBeNull()
        ->and(Hash::check('4567', $cashier->password))->toBeTrue();
});

test('cashier cannot access admin staff management routes', function () {
    $cashier = User::factory()->create([
        'role' => 'cashier',
        'status' => 'active',
    ]);

    $this->actingAs($cashier)
        ->get('/admin/staff')
        ->assertRedirect(route('cashier.pos'));

    $this->actingAs($cashier)
        ->post('/admin/staff', [
            'fname' => 'Hack',
            'lname' => 'User',
            'email' => 'hack@pharmacy.local',
            'role' => 'admin',
            'status' => 'active',
            'password' => '1234',
            'password_confirmation' => '1234',
        ])
        ->assertRedirect(route('cashier.pos'));
});

test('cashier can change her own password using a 4-character password', function () {
    $cashier = User::factory()->create([
        'role' => 'cashier',
        'status' => 'active',
        'password' => 'oldpass',
    ]);

    $this->actingAs($cashier)
        ->put('/account/password', [
            'current_password' => 'wrongpass',
            'password' => '9876',
            'password_confirmation' => '9876',
        ])
        ->assertSessionHasErrors('current_password');

    $this->actingAs($cashier)
        ->put('/account/password', [
            'current_password' => 'oldpass',
            'password' => '9876',
            'password_confirmation' => '9876',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    expect(Hash::check('9876', $cashier->fresh()->password))->toBeTrue();
});

test('admin can reset a cashier password directly without knowing old password', function () {
    $cashier = User::factory()->create([
        'role' => 'cashier',
        'status' => 'active',
        'password' => 'forgotten',
    ]);

    $this->actingAs($this->admin)
        ->put("/admin/staff/{$cashier->id}/password", [
            'password' => '2468',
            'password_confirmation' => '2468',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect();

    expect(Hash::check('2468', $cashier->fresh()->password))->toBeTrue();
});

test('deactivated cashier cannot log in and active session is terminated', function () {
    $cashier = User::factory()->create([
        'email' => 'inactive@pharmacy.local',
        'role' => 'cashier',
        'status' => 'inactive',
        'password' => '1234',
    ]);

    $this->post('/login', [
        'email' => 'inactive@pharmacy.local',
        'password' => '1234',
    ])->assertSessionHasErrors('email');

    $this->assertGuest();

    $this->actingAs($cashier)
        ->get('/cashier/pos')
        ->assertRedirect(route('login'));

    $this->assertGuest();
});

test('admin cannot delete self or delete a cashier who has shift history', function () {
    $this->actingAs($this->admin)
        ->delete("/admin/staff/{$this->admin->id}")
        ->assertSessionHas('error');

    expect(User::find($this->admin->id))->not->toBeNull();

    $cashierWithShift = User::factory()->create([
        'role' => 'cashier',
        'status' => 'active',
    ]);

    CashierShift::create([
        'cashier_id' => $cashierWithShift->id,
        'device_terminal_id' => 'TERM-01',
        'opening_float' => 1000,
        'cash_sales_total' => 0,
        'non_cash_sales_total' => 0,
        'cash_drops_total' => 0,
        'expected_cash' => 1000,
        'closing_cash' => 1000,
        'cash_difference' => 0,
        'status' => 'closed',
        'opened_at' => now()->subHours(4),
        'closed_at' => now(),
    ]);

    $this->actingAs($this->admin)
        ->delete("/admin/staff/{$cashierWithShift->id}")
        ->assertSessionHas('error');

    expect(User::find($cashierWithShift->id))->not->toBeNull();
});
