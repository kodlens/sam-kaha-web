<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('categories', function (Blueprint $table) {
            $table->id();
            $table->string('name', 100)->unique();
            $table->string('slug', 120)->unique();
            $table->enum('department', ['medicine', 'grocery', 'medical_supply'])->default('medicine')->index();
            $table->string('color', 30)->default('emerald');
            $table->text('description')->nullable();
            $table->integer('sort_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::table('products', function (Blueprint $table) {
            $table->foreignId('category_id')
                ->nullable()
                ->after('category')
                ->constrained('categories')
                ->nullOnDelete();
        });

        // Backfill existing distinct product categories so live records are linked immediately
        if (Schema::hasTable('products')) {
            $existing = DB::table('products')
                ->select('category', 'product_type')
                ->whereNotNull('category')
                ->where('category', '!=', '')
                ->get();

            $seen = [];
            $order = 1;

            foreach ($existing as $row) {
                $name = trim($row->category);
                $key = mb_strtolower($name);

                if (! isset($seen[$key])) {
                    $dept = in_array($row->product_type, ['medicine', 'grocery', 'medical_supply'], true)
                        ? $row->product_type
                        : 'medicine';

                    $color = match ($dept) {
                        'medicine' => 'emerald',
                        'grocery' => 'blue',
                        'medical_supply' => 'purple',
                    };

                    $baseSlug = Str::slug($name) ?: 'category';
                    $slug = $baseSlug;
                    $suffix = 1;
                    while (DB::table('categories')->where('slug', $slug)->exists()) {
                        $slug = "{$baseSlug}-{$suffix}";
                        $suffix++;
                    }

                    $catId = DB::table('categories')->insertGetId([
                        'name' => $name,
                        'slug' => $slug,
                        'department' => $dept,
                        'color' => $color,
                        'sort_order' => $order++,
                        'is_active' => true,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);

                    $seen[$key] = $catId;
                }

                DB::table('products')
                    ->where('category', $row->category)
                    ->whereNull('category_id')
                    ->update(['category_id' => $seen[$key]]);
            }
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropConstrainedForeignId('category_id');
        });

        Schema::dropIfExists('categories');
    }
};
