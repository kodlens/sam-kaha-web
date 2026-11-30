<?php

use App\Models\BusinessSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function () {
    $db = config('database.connections.'.config('database.default').'.database');
    if ($db !== ':memory:' && ! str_ends_with((string) $db, '_test')) {
        $this->fail("Refusing to run destructive tests against database '{$db}'.");
    }

    BusinessSetting::clearCache();
    $this->admin = User::factory()->create(['role' => 'admin', 'status' => 'active']);
});

it('defaults business name to SamPOS and shares it across Inertia pages', function () {
    $this->get('/')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('business.business_name', 'SamPOS')
            ->where('business.business_tagline', 'Pharmacy & Convenience POS')
        );
});

it('allows admin to update business name and tagline and reflects immediately', function () {
    $this->actingAs($this->admin)
        ->get('/admin/settings')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/settings/index')
            ->where('settings.business_name', 'SamPOS')
        );

    $this->actingAs($this->admin)
        ->put('/admin/settings', [
            'business_name' => 'Grace Care Pharmacy',
            'business_tagline' => 'Community Drugstore & Convenience',
        ])
        ->assertRedirect();

    expect(BusinessSetting::currentData())->toBe([
        'business_name' => 'Grace Care Pharmacy',
        'business_tagline' => 'Community Drugstore & Convenience',
    ]);

    $this->actingAs($this->admin)
        ->get('/admin/dashboard')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('business.business_name', 'Grace Care Pharmacy')
            ->where('business.business_tagline', 'Community Drugstore & Convenience')
        );
});

it('validates that business_name cannot be empty', function () {
    $this->actingAs($this->admin)
        ->put('/admin/settings', [
            'business_name' => '   ',
            'business_tagline' => 'Optional subtitle',
        ])
        ->assertSessionHasErrors(['business_name']);
});
