<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Product;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class CategoryController extends Controller
{
    /**
     * Display a listing of product categories.
     */
    public function index(Request $request): Response
    {
        $search = $request->input('search');
        $department = $request->input('department');
        $status = $request->input('status');

        $query = Category::withCount('products');

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('description', 'like', "%{$search}%");
            });
        }

        if ($department && in_array($department, ['medicine', 'grocery', 'medical_supply'], true)) {
            $query->where('department', $department);
        }

        if ($status !== null && $status !== '') {
            $query->where('is_active', $status === 'active' || $status === '1' || $status === true);
        }

        $categories = $query
            ->orderBy('sort_order', 'asc')
            ->orderBy('name', 'asc')
            ->get();

        $counts = [
            'all' => Category::count(),
            'medicine' => Category::where('department', 'medicine')->count(),
            'grocery' => Category::where('department', 'grocery')->count(),
            'medical_supply' => Category::where('department', 'medical_supply')->count(),
        ];

        return Inertia::render('admin/categories/index', [
            'categories' => $categories,
            'counts' => $counts,
            'filters' => [
                'search' => $search ?? '',
                'department' => $department ?? '',
                'status' => $status ?? '',
            ],
        ]);
    }

    /**
     * Store a newly created category.
     */
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100', 'unique:categories,name'],
            'department' => ['required', 'in:medicine,grocery,medical_supply'],
            'color' => ['nullable', 'string', 'max:30'],
            'description' => ['nullable', 'string', 'max:500'],
            'sort_order' => ['nullable', 'integer', 'min:0'],
            'is_active' => ['boolean'],
        ]);

        $slug = $this->uniqueSlug($validated['name']);

        Category::create([
            'name' => trim($validated['name']),
            'slug' => $slug,
            'department' => $validated['department'],
            'color' => $validated['color'] ?? 'emerald',
            'description' => $validated['description'] ?? null,
            'sort_order' => $validated['sort_order'] ?? (Category::max('sort_order') + 1),
            'is_active' => $request->boolean('is_active', true),
        ]);

        return redirect()->back()->with('success', "Category '{$validated['name']}' created successfully.");
    }

    /**
     * Update the specified category and sync linked product labels.
     */
    public function update(Request $request, Category $category): RedirectResponse
    {
        $validated = $request->validate([
            'name' => [
                'required',
                'string',
                'max:100',
                Rule::unique('categories', 'name')->ignore($category->id),
            ],
            'department' => ['required', 'in:medicine,grocery,medical_supply'],
            'color' => ['nullable', 'string', 'max:30'],
            'description' => ['nullable', 'string', 'max:500'],
            'sort_order' => ['nullable', 'integer', 'min:0'],
            'is_active' => ['boolean'],
        ]);

        DB::transaction(function () use ($category, $validated, $request) {
            $newName = trim($validated['name']);
            $oldName = $category->name;

            $category->update([
                'name' => $newName,
                'slug' => $newName !== $oldName ? $this->uniqueSlug($newName, $category->id) : $category->slug,
                'department' => $validated['department'],
                'color' => $validated['color'] ?? 'emerald',
                'description' => $validated['description'] ?? null,
                'sort_order' => $validated['sort_order'] ?? $category->sort_order,
                'is_active' => $request->boolean('is_active', true),
            ]);

            if ($newName !== $oldName) {
                Product::where('category_id', $category->id)->update(['category' => $newName]);
            }
        });

        return redirect()->back()->with('success', "Category '{$validated['name']}' updated successfully.");
    }

    /**
     * Toggle active/inactive status.
     */
    public function toggleStatus(Category $category): RedirectResponse
    {
        $category->update([
            'is_active' => ! $category->is_active,
        ]);

        $statusStr = $category->is_active ? 'activated' : 'deactivated';

        return redirect()->back()->with('success', "Category '{$category->name}' has been {$statusStr}.");
    }

    /**
     * Remove the specified category if no products depend on it.
     */
    public function destroy(Category $category): RedirectResponse
    {
        $productCount = $category->products()->count();

        if ($productCount > 0) {
            return redirect()->back()->with(
                'error',
                "Cannot delete '{$category->name}' because {$productCount} item(s) are assigned to it. Reassign those items or deactivate this category instead."
            );
        }

        $name = $category->name;
        $category->delete();

        return redirect()->back()->with('success', "Category '{$name}' deleted successfully.");
    }

    private function uniqueSlug(string $name, ?int $ignoreId = null): string
    {
        $base = Str::slug($name) ?: 'category';
        $slug = $base;
        $suffix = 1;

        while (
            Category::where('slug', $slug)
                ->when($ignoreId, fn ($q) => $q->where('id', '!=', $ignoreId))
                ->exists()
        ) {
            $slug = "{$base}-{$suffix}";
            $suffix++;
        }

        return $slug;
    }
}
