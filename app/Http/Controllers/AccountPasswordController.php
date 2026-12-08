<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rules\Password;

class AccountPasswordController extends Controller
{
    /**
     * Allow any authenticated active user (Cashier or Admin) to update their own password.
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
            'current_password' => ['required', 'string', 'current_password'],
            'password' => ['required', 'string', Password::defaults(), 'confirmed'],
        ], [
            'current_password.current_password' => 'Your current password is incorrect.',
            'password.min' => 'New password must be at least 4 characters.',
            'password.confirmed' => 'New password confirmation does not match.',
        ]);

        $user->update([
            'password' => $validated['password'],
        ]);

        return back()->with('success', 'Your password has been updated successfully.');
    }
}
