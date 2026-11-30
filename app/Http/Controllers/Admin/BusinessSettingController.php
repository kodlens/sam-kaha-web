<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\BusinessSetting;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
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
     * Update the business name & tagline used across the POS, receipts, and reports.
     */
    public function update(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'business_name' => ['required', 'string', 'max:120'],
            'business_tagline' => ['nullable', 'string', 'max:160'],
        ]);

        $record = BusinessSetting::query()->first();

        $payload = [
            'business_name' => trim($validated['business_name']),
            'business_tagline' => isset($validated['business_tagline'])
                ? trim($validated['business_tagline'])
                : '',
        ];

        if ($record) {
            $record->update($payload);
        } else {
            BusinessSetting::create($payload);
        }

        BusinessSetting::clearCache();

        return back()->with('success', 'Business settings updated successfully.');
    }
}
