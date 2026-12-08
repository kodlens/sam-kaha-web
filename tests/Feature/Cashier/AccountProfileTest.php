<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function () {
    $db = config('database.connections.'.config('database.default').'.database');
    if ($db !== ':memory:' && ! str_ends_with((string) $db, '_test')) {
        $this->fail("Refusing to run destructive tests against database '{$db}'.");
    }

    $this->cashier = User::factory()->create([
        'role' => 'cashier',
        'status' => 'active',
        'email' => 'cashier1@example.com',
        'fname' => 'Ana',
        'lname' => 'Cruz',
        'name' => 'Ana Cruz',
    ]);
});

test('cashier can update their own name, sex and phone', function () {
    $this->actingAs($this->cashier)
        ->put('/account/profile', [
            'fname' => 'Maria',
            'mname' => 'Santos',
            'lname' => 'Reyes',
            'sex' => 'female',
            'phone' => '09171234567',
        ])
        ->assertSessionHasNoErrors();

    $this->cashier->refresh();

    expect($this->cashier->fname)->toBe('Maria');
    expect($this->cashier->mname)->toBe('Santos');
    expect($this->cashier->lname)->toBe('Reyes');
    expect($this->cashier->name)->toBe('Maria Santos Reyes');
    expect($this->cashier->sex)->toBe('female');
    expect($this->cashier->phone)->toBe('09171234567');
});

test('cashier cannot change their username through the account profile endpoint', function () {
    $this->actingAs($this->cashier)
        ->put('/account/profile', [
            'fname' => 'Ana',
            'lname' => 'Cruz',
            'email' => 'hacked@example.com',
            'role' => 'admin',
        ])
        ->assertSessionHasNoErrors();

    $this->cashier->refresh();

    expect($this->cashier->email)->toBe('cashier1@example.com');
    expect($this->cashier->role)->toBe('cashier');
});

test('cashier cannot change their username through the settings profile endpoint', function () {
    $this->actingAs($this->cashier)
        ->patch(route('profile.update'), [
            'name' => 'Ana Cruz',
            'email' => 'hacked@example.com',
        ]);

    expect($this->cashier->refresh()->email)->toBe('cashier1@example.com');
});

test('admin can still change their own email through the settings profile endpoint', function () {
    $admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);

    $this->actingAs($admin)
        ->patch(route('profile.update'), [
            'name' => 'Admin User',
            'email' => 'new-admin@example.com',
        ])
        ->assertSessionHasNoErrors();

    expect($admin->refresh()->email)->toBe('new-admin@example.com');
});

test('first and last name are required', function () {
    $this->actingAs($this->cashier)
        ->put('/account/profile', ['fname' => '', 'lname' => ''])
        ->assertSessionHasErrors(['fname', 'lname']);
});
