<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Location;
use App\Models\Product;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class LocationController extends Controller
{
    /**
     * Display the list of shelf / storage locations.
     */
    public function index(Request $request): Response
    {
        $search = $request->input('search');
        $status = $request->input('status');

        $query = Location::withCount('products');

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('description', 'like', "%{$search}%");
            });
        }

        if ($status === 'active' || $status === 'inactive') {
            $query->where('is_active', $status === 'active');
        }

        $locations = $query
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get();

        return Inertia::render('admin/locations/index', [
            'locations' => $locations,
            'counts' => [
                'all' => Location::count(),
                'active' => Location::where('is_active', true)->count(),
                'unassigned_products' => Product::whereNull('location_id')->count(),
            ],
            'filters' => [
                'search' => $search ?? '',
                'status' => $status ?? '',
            ],
        ]);
    }

    /**
     * Store a new location.
     */
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate($this->rules());

        $name = $this->cleanName($validated['name']);

        Location::create([
            'name' => $name,
            'description' => $validated['description'] ?? null,
            'sort_order' => $validated['sort_order'] ?? ((int) Location::max('sort_order') + 1),
            'is_active' => $request->boolean('is_active', true),
        ]);

        return redirect()->back()->with('success', "Location '{$name}' created successfully.");
    }

    /**
     * Update an existing location.
     */
    public function update(Request $request, Location $location): RedirectResponse
    {
        $validated = $request->validate($this->rules($location->id));

        $name = $this->cleanName($validated['name']);

        $location->update([
            'name' => $name,
            'description' => $validated['description'] ?? null,
            'sort_order' => $validated['sort_order'] ?? $location->sort_order,
            'is_active' => $request->boolean('is_active', true),
        ]);

        return redirect()->back()->with('success', "Location '{$name}' updated successfully.");
    }

    /**
     * Toggle active / hidden.
     */
    public function toggleStatus(Location $location): RedirectResponse
    {
        $location->update(['is_active' => ! $location->is_active]);

        $statusStr = $location->is_active ? 'activated' : 'deactivated';

        return redirect()->back()->with('success', "Location '{$location->name}' has been {$statusStr}.");
    }

    /**
     * Delete a location only when no products are assigned to it.
     */
    public function destroy(Location $location): RedirectResponse
    {
        $productCount = $location->products()->count();

        if ($productCount > 0) {
            return redirect()->back()->with(
                'error',
                "Cannot delete '{$location->name}' because {$productCount} item(s) are assigned to it. Move those items to another location or deactivate this location instead."
            );
        }

        $name = $location->name;
        $location->delete();

        return redirect()->back()->with('success', "Location '{$name}' deleted successfully.");
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    private function rules(?int $ignoreId = null): array
    {
        return [
            'name' => [
                'required',
                'string',
                'max:100',
                // Case-insensitive uniqueness ("Shelf A1" = "shelf a1").
                function (string $attribute, mixed $value, \Closure $fail) use ($ignoreId): void {
                    $name = mb_strtolower($this->cleanName((string) $value));
                    $exists = Location::query()
                        ->whereRaw('LOWER(TRIM(name)) = ?', [$name])
                        ->when($ignoreId !== null, fn ($q) => $q->where('id', '!=', $ignoreId))
                        ->exists();

                    if ($exists) {
                        $fail('A location with this name already exists.');
                    }
                },
            ],
            'description' => ['nullable', 'string', 'max:500'],
            'sort_order' => ['nullable', 'integer', 'min:0'],
            'is_active' => ['boolean'],
        ];
    }

    private function cleanName(string $name): string
    {
        return preg_replace('/\s+/', ' ', trim($name)) ?? trim($name);
    }
}
