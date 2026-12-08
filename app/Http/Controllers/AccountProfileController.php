<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class AccountProfileController extends Controller
{
    /**
     * Allow any authenticated active user (Cashier or Admin) to update their own
     * personal details. The login username (email), role, status and PIN are
     * intentionally NOT editable here — only an administrator can change those
     * through Staff Management.
     */
    public function update(Request $request): RedirectResponse
    {
        $user = $request->user();

        if (! $user) {
            return redirect()->route('login');
        }

        if (! $user->isActive()) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();

            return redirect()->route('login')->withErrors([
                'email' => 'Your account has been deactivated. Please contact an administrator.',
            ]);
        }

        $validated = $request->validate([
            'fname' => ['required', 'string', 'max:100'],
            'mname' => ['nullable', 'string', 'max:100'],
            'lname' => ['required', 'string', 'max:100'],
            'sex' => ['nullable', 'in:male,female'],
            'phone' => ['nullable', 'string', 'max:30'],
        ], [
            'fname.required' => 'First name is required.',
            'lname.required' => 'Last name is required.',
        ]);

        $fname = trim($validated['fname']);
        $mname = ! empty($validated['mname']) ? trim((string) $validated['mname']) : null;
        $lname = trim($validated['lname']);
        $fullName = preg_replace('/\s+/', ' ', trim("{$fname} {$mname} {$lname}")) ?: "{$fname} {$lname}";

        $user->update([
            'fname' => $fname,
            'mname' => $mname,
            'lname' => $lname,
            'sex' => $validated['sex'] ?? null,
            'name' => $fullName,
            'phone' => ! empty($validated['phone']) ? trim((string) $validated['phone']) : null,
        ]);

        return back()->with('success', 'Your profile has been updated successfully.');
    }
}
