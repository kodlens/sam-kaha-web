<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('initial user can register when database has zero users', function () {
    expect(User::count())->toBe(0);

    $this->get(route('register'))->assertOk();

    $response = $this->post(route('register.store'), [
        'fname' => 'Initial',
        'lname' => 'Admin',
        'sex' => 'female',
        'email' => 'owner@pharmacy.local',
        'password' => '1234',
        'password_confirmation' => '1234',
    ]);

    $this->assertAuthenticated();
    $response->assertRedirect(route('dashboard', absolute: false));

    $owner = User::where('email', 'owner@pharmacy.local')->first();
    expect($owner)->not->toBeNull()
        ->and($owner->role)->toBe('admin');
});

test('public registration is disabled once at least one user exists', function () {
    User::factory()->create(['role' => 'admin', 'status' => 'active']);

    $this->get(route('register'))->assertRedirect(route('login'));

    $this->post(route('register.store'), [
        'fname' => 'Unauthorized',
        'lname' => 'Visitor',
        'email' => 'stranger@pharmacy.local',
        'password' => '1234',
        'password_confirmation' => '1234',
    ])->assertRedirect(route('login'));

    expect(User::where('email', 'stranger@pharmacy.local')->exists())->toBeFalse();
});
