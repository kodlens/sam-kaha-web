<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\BusinessSetting;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
use Inertia\Inertia;
use Inertia\Response;

class BusinessSettingController extends Controller
{
    /**
     * Display the Admin Website & Business Settings page.
     */
    public function edit(): Response
    {
        return Inertia::render('admin/settings/index', [
            'settings' => BusinessSetting::currentData(),
        ]);
    }

    /**
     * Update the business identity & receipt settings used across the POS, receipts, and reports.
     */
    public function update(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'business_name' => ['required', 'string', 'max:120'],
            'business_tagline' => ['nullable', 'string', 'max:160'],
            'business_address' => ['nullable', 'string', 'max:255'],
            'fda_lto_number' => ['nullable', 'string', 'max:100'],
            'tin_number' => ['nullable', 'string', 'max:100'],
            'receipt_title' => ['nullable', 'string', 'max:80'],
            'receipt_footer_note' => ['nullable', 'string', 'max:255'],
            'show_bir_tax_breakdown' => ['nullable', 'boolean'],
        ]);

        $record = BusinessSetting::query()->first();

        $payload = [
            'business_name' => trim($validated['business_name']),
            'business_tagline' => isset($validated['business_tagline'])
                ? trim($validated['business_tagline'])
                : '',
        ];

        if (Schema::hasColumn('business_settings', 'receipt_title')) {
            $receiptTitle = array_key_exists('receipt_title', $validated)
                ? trim((string) ($validated['receipt_title'] ?? ''))
                : ($record?->receipt_title ?? BusinessSetting::DEFAULT_RECEIPT_TITLE);

            $payload['business_address'] = array_key_exists('business_address', $validated)
                ? trim((string) ($validated['business_address'] ?? ''))
                : ($record?->business_address ?? BusinessSetting::DEFAULT_ADDRESS);
            $payload['fda_lto_number'] = array_key_exists('fda_lto_number', $validated)
                ? trim((string) ($validated['fda_lto_number'] ?? ''))
                : ($record?->fda_lto_number ?? '');
            $payload['tin_number'] = array_key_exists('tin_number', $validated)
                ? trim((string) ($validated['tin_number'] ?? ''))
                : ($record?->tin_number ?? '');
            $payload['receipt_title'] = $receiptTitle !== ''
                ? $receiptTitle
                : BusinessSetting::DEFAULT_RECEIPT_TITLE;
            $payload['receipt_footer_note'] = array_key_exists('receipt_footer_note', $validated)
                ? trim((string) ($validated['receipt_footer_note'] ?? ''))
                : ($record?->receipt_footer_note ?? BusinessSetting::DEFAULT_RECEIPT_FOOTER_NOTE);
            $payload['show_bir_tax_breakdown'] = array_key_exists('show_bir_tax_breakdown', $validated)
                ? (bool) $validated['show_bir_tax_breakdown']
                : (bool) ($record?->show_bir_tax_breakdown ?? false);
        }

        if ($record) {
            $record->update($payload);
        } else {
            BusinessSetting::create($payload);
        }

        BusinessSetting::clearCache();

        return back()->with('success', 'Business settings updated successfully.');
    }
}
