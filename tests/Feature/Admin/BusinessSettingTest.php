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

it('defaults business name and Sales Order receipt fields and shares them across Inertia pages', function () {
    $this->get('/')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('business.business_name', 'SamPOS')
            ->where('business.business_tagline', 'Pharmacy & Convenience POS')
            ->where('business.business_address', 'Maranding Lala')
            ->where('business.fda_lto_number', '')
            ->where('business.tin_number', '')
            ->where('business.receipt_title', 'Sales Order')
            ->where('business.receipt_footer_note', 'This serves as your Sales Order.')
            ->where('business.show_bir_tax_breakdown', false)
        );
});

it('allows admin to update business identity and receipt settings and reflects immediately', function () {
    $this->actingAs($this->admin)
        ->get('/admin/settings')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/settings/index')
            ->where('settings.business_name', 'SamPOS')
            ->where('settings.receipt_title', 'Sales Order')
        );

    $this->actingAs($this->admin)
        ->put('/admin/settings', [
            'business_name' => 'Grace Care Pharmacy',
            'business_tagline' => 'Community Drugstore & Convenience',
            'business_address' => 'Maranding, Lala, Lanao del Norte',
            'fda_lto_number' => 'CDRR-X-DS-123456',
            'tin_number' => '',
            'receipt_title' => 'Sales Order',
            'receipt_footer_note' => 'This serves as your Sales Order.',
            'show_bir_tax_breakdown' => false,
        ])
        ->assertRedirect();

    expect(BusinessSetting::currentData())->toBe([
        'business_name' => 'Grace Care Pharmacy',
        'business_tagline' => 'Community Drugstore & Convenience',
        'business_address' => 'Maranding, Lala, Lanao del Norte',
        'fda_lto_number' => 'CDRR-X-DS-123456',
        'tin_number' => '',
        'receipt_title' => 'Sales Order',
        'receipt_footer_note' => 'This serves as your Sales Order.',
        'show_bir_tax_breakdown' => false,
    ]);

    $this->actingAs($this->admin)
        ->get('/admin/dashboard')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('business.business_name', 'Grace Care Pharmacy')
            ->where('business.business_tagline', 'Community Drugstore & Convenience')
            ->where('business.business_address', 'Maranding, Lala, Lanao del Norte')
            ->where('business.receipt_title', 'Sales Order')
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
