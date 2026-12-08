<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\CashierShift;
use App\Models\HeldCart;
use App\Models\ShiftCashDrop;
use App\Models\StatutoryDiscountLog;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class StaffController extends Controller
{
    /**
     * Display the Staff & Cashiers management directory.
     */
    public function index(Request $request): Response
    {
        $search = trim((string) $request->input('search', ''));
        $role = trim((string) $request->input('role', ''));
        $status = trim((string) $request->input('status', ''));

        $query = User::query()
            ->withCount(['shifts', 'transactions'])
            ->with([
                'shifts' => fn ($q) => $q->where('status', 'open')->latest('opened_at'),
            ]);

        if ($search !== '') {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('fname', 'like', "%{$search}%")
                    ->orWhere('mname', 'like', "%{$search}%")
                    ->orWhere('lname', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('phone', 'like', "%{$search}%");
            });
        }

        if (in_array($role, ['admin', 'cashier'], true)) {
            $query->where('role', $role);
        }

        if (in_array($status, ['active', 'inactive'], true)) {
            $query->where('status', $status);
        }

        $staff = $query
            ->orderByRaw("CASE WHEN role = 'admin' THEN 0 ELSE 1 END")
            ->orderByRaw("CASE WHEN status = 'active' THEN 0 ELSE 1 END")
            ->orderBy('name', 'asc')
            ->get()
            ->map(function (User $member): array {
                /** @var CashierShift|null $openShift */
                $openShift = $member->shifts->first();

                return [
                    'id' => $member->id,
                    'fname' => $member->fname,
                    'mname' => $member->mname,
                    'lname' => $member->lname,
                    'name' => $member->name,
                    'sex' => $member->sex,
                    'email' => $member->email,
                    'phone' => $member->phone,
                    'role' => $member->role,
                    'status' => $member->status,
                    'pin' => $member->pin,
                    'shifts_count' => (int) ($member->shifts_count ?? 0),
                    'transactions_count' => (int) ($member->transactions_count ?? 0),
                    'open_shift_id' => $openShift?->id,
                    'created_at' => $member->created_at?->toIso8601String(),
                ];
            })
            ->values();

        $counts = [
            'all' => User::count(),
            'admins' => User::where('role', 'admin')->count(),
            'cashiers' => User::where('role', 'cashier')->count(),
            'active' => User::where('status', 'active')->count(),
            'inactive' => User::where('status', 'inactive')->count(),
            'open_shifts' => CashierShift::where('status', 'open')->count(),
        ];

        return Inertia::render('admin/staff/index', [
            'staff' => $staff,
            'counts' => $counts,
            'filters' => [
                'search' => $search,
                'role' => $role,
                'status' => $status,
            ],
        ]);
    }

    /**
     * Create a new Admin or Cashier user account.
     */
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'fname' => ['required', 'string', 'max:100'],
            'mname' => ['nullable', 'string', 'max:100'],
            'lname' => ['required', 'string', 'max:100'],
            'sex' => ['nullable', 'in:male,female'],
            'email' => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'phone' => ['nullable', 'string', 'max:30'],
            'role' => ['required', 'in:admin,cashier'],
            'status' => ['required', 'in:active,inactive'],
            'pin' => ['nullable', 'digits_between:4,10'],
            'password' => ['required', 'string', Password::defaults(), 'confirmed'],
        ], [
            'fname.required' => 'First name is required.',
            'lname.required' => 'Last name is required.',
            'password.min' => 'Password must be at least 4 characters.',
            'pin.digits_between' => 'PIN must contain 4 to 10 digits.',
        ]);

        $pin = ! empty($validated['pin']) ? trim((string) $validated['pin']) : null;
        $this->ensureUniqueAdminPin($validated['role'], $pin);

        $fname = trim($validated['fname']);
        $mname = ! empty($validated['mname']) ? trim((string) $validated['mname']) : null;
        $lname = trim($validated['lname']);
        $fullName = preg_replace('/\s+/', ' ', trim("{$fname} {$mname} {$lname}")) ?: "{$fname} {$lname}";

        User::create([
            'fname' => $fname,
            'mname' => $mname,
            'lname' => $lname,
            'sex' => $validated['sex'] ?? null,
            'name' => $fullName,
            'email' => strtolower(trim($validated['email'])),
            'email_verified_at' => now(),
            'phone' => ! empty($validated['phone']) ? trim((string) $validated['phone']) : null,
            'role' => $validated['role'],
            'status' => $validated['status'],
            'pin' => $pin,
            'password' => $validated['password'],
        ]);

        $roleLabel = $validated['role'] === 'admin' ? 'Administrator' : 'Cashier';

        return redirect()->back()->with('success', "{$roleLabel} account '{$fullName}' created successfully.");
    }

    /**
     * Update an existing staff or cashier account.
     */
    public function update(Request $request, User $staff): RedirectResponse
    {
        $currentUser = $request->user();

        $validated = $request->validate([
            'fname' => ['required', 'string', 'max:100'],
            'mname' => ['nullable', 'string', 'max:100'],
            'lname' => ['required', 'string', 'max:100'],
            'sex' => ['nullable', 'in:male,female'],
            'email' => [
                'required',
                'string',
                'email',
                'max:255',
                Rule::unique('users', 'email')->ignore($staff->id),
            ],
            'phone' => ['nullable', 'string', 'max:30'],
            'role' => ['required', 'in:admin,cashier'],
            'status' => ['required', 'in:active,inactive'],
            'pin' => ['nullable', 'digits_between:4,10'],
            'password' => ['nullable', 'string', Password::defaults(), 'confirmed'],
        ], [
            'fname.required' => 'First name is required.',
            'lname.required' => 'Last name is required.',
            'password.min' => 'Password must be at least 4 characters.',
            'pin.digits_between' => 'PIN must contain 4 to 10 digits.',
        ]);

        if ($currentUser && $staff->id === $currentUser->id) {
            if ($validated['role'] !== 'admin') {
                return redirect()->back()->with('error', 'You cannot demote your own administrator account.');
            }
            if ($validated['status'] !== 'active') {
                return redirect()->back()->with('error', 'You cannot deactivate your own currently signed-in account.');
            }
        }

        if (
            $staff->role === 'admin' &&
            $staff->status === 'active' &&
            ($validated['role'] !== 'admin' || $validated['status'] !== 'active') &&
            ! $this->hasAnotherActiveAdmin($staff->id)
        ) {
            return redirect()->back()->with('error', 'At least one active administrator account must remain in the system.');
        }

        if ($validated['status'] === 'inactive') {
            $openShift = $staff->activeShift();
            if ($openShift) {
                return redirect()->back()->with(
                    'error',
                    "Cannot deactivate '{$staff->name}' while Shift #{$openShift->id} is still open. Close or force-close their shift first."
                );
            }
        }

        $pin = ! empty($validated['pin']) ? trim((string) $validated['pin']) : null;
        $this->ensureUniqueAdminPin($validated['role'], $pin, $staff->id);

        $fname = trim($validated['fname']);
        $mname = ! empty($validated['mname']) ? trim((string) $validated['mname']) : null;
        $lname = trim($validated['lname']);
        $fullName = preg_replace('/\s+/', ' ', trim("{$fname} {$mname} {$lname}")) ?: "{$fname} {$lname}";

        $payload = [
            'fname' => $fname,
            'mname' => $mname,
            'lname' => $lname,
            'sex' => $validated['sex'] ?? null,
            'name' => $fullName,
            'email' => strtolower(trim($validated['email'])),
            'phone' => ! empty($validated['phone']) ? trim((string) $validated['phone']) : null,
            'role' => $validated['role'],
            'status' => $validated['status'],
            'pin' => $pin,
        ];

        if ($staff->email_verified_at === null) {
            $payload['email_verified_at'] = now();
        }

        if (! empty($validated['password'])) {
            $payload['password'] = $validated['password'];
        }

        $staff->update($payload);

        return redirect()->back()->with('success', "Account '{$fullName}' updated successfully.");
    }

    /**
     * Directly reset a staff member or cashier's password (e.g., forgotten password).
     */
    public function resetPassword(Request $request, User $staff): RedirectResponse
    {
        $validated = $request->validate([
            'password' => ['required', 'string', Password::defaults(), 'confirmed'],
        ], [
            'password.min' => 'New password must be at least 4 characters.',
            'password.confirmed' => 'Password confirmation does not match.',
        ]);

        $staff->update([
            'password' => $validated['password'],
        ]);

        return redirect()->back()->with('success', "Password for '{$staff->name}' has been reset.");
    }

    /**
     * Quickly activate or deactivate a staff/cashier account.
     */
    public function toggleStatus(Request $request, User $staff): RedirectResponse
    {
        $currentUser = $request->user();

        if ($currentUser && $staff->id === $currentUser->id) {
            return redirect()->back()->with('error', 'You cannot deactivate your own currently signed-in account.');
        }

        $nextStatus = $staff->status === 'active' ? 'inactive' : 'active';

        if ($nextStatus === 'inactive') {
            if ($staff->role === 'admin' && ! $this->hasAnotherActiveAdmin($staff->id)) {
                return redirect()->back()->with('error', 'Cannot deactivate the last active administrator account.');
            }

            $openShift = $staff->activeShift();
            if ($openShift) {
                return redirect()->back()->with(
                    'error',
                    "Cannot deactivate '{$staff->name}' while Shift #{$openShift->id} is still open. Close or force-close their shift first."
                );
            }
        }

        $staff->update([
            'status' => $nextStatus,
        ]);

        $actionWord = $nextStatus === 'active' ? 'activated' : 'deactivated';

        return redirect()->back()->with('success', "Account '{$staff->name}' has been {$actionWord}.");
    }

    /**
     * Permanently delete a user only if they have zero POS sales, shifts, or audit history.
     */
    public function destroy(Request $request, User $staff): RedirectResponse
    {
        $currentUser = $request->user();

        if ($currentUser && $staff->id === $currentUser->id) {
            return redirect()->back()->with('error', 'You cannot delete your own currently signed-in account.');
        }

        if ($staff->role === 'admin' && $staff->status === 'active' && ! $this->hasAnotherActiveAdmin($staff->id)) {
            return redirect()->back()->with('error', 'Cannot delete the last active administrator account.');
        }

        $hasHistory = $staff->transactions()->exists()
            || $staff->shifts()->exists()
            || $staff->stockMovements()->exists()
            || ShiftCashDrop::where('cashier_id', $staff->id)->orWhere('authorized_by', $staff->id)->exists()
            || StatutoryDiscountLog::where('cashier_id', $staff->id)->exists();

        if ($hasHistory) {
            return redirect()->back()->with(
                'error',
                "Cannot delete '{$staff->name}' because historical sales, shifts, or stock records are linked to this account. Deactivate the account instead to preserve audit history."
            );
        }

        HeldCart::where('cashier_id', $staff->id)->delete();

        $name = $staff->name;
        $staff->delete();

        return redirect()->back()->with('success', "Account '{$name}' deleted successfully.");
    }

    private function hasAnotherActiveAdmin(int $excludeUserId): bool
    {
        return User::where('role', 'admin')
            ->where('status', 'active')
            ->where('id', '!=', $excludeUserId)
            ->exists();
    }

    private function ensureUniqueAdminPin(string $role, ?string $pin, ?int $ignoreId = null): void
    {
        if ($role !== 'admin' || $pin === null || $pin === '') {
            return;
        }

        $exists = User::where('role', 'admin')
            ->where('pin', $pin)
            ->when($ignoreId !== null, fn ($q) => $q->where('id', '!=', $ignoreId))
            ->exists();

        if ($exists) {
            throw ValidationException::withMessages([
                'pin' => 'This Manager Override PIN is already assigned to another administrator.',
            ]);
        }
    }
}
