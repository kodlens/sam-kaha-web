<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->boolean('track_batch_expiry')
                ->default(true)
                ->after('sc_pwd_discountable');
            $table->integer('stock_quantity')
                ->default(0)
                ->after('track_batch_expiry');
        });

        // Medicines (and perishable milk formula like PediaSure) keep track_batch_expiry = true (FEFO).
        // Standard Groceries & Medical Supplies default to track_batch_expiry = false (Simple Stock)
        // and inherit their current active batch stock into stock_quantity so no stock is lost.
        if (Schema::hasTable('products')) {
            $nonFefoProducts = DB::table('products')
                ->whereIn('product_type', ['grocery', 'medical_supply'])
                ->where('sku', '!=', 'PED-PLUS-850G')
                ->get(['id']);

            $today = now()->toDateString();

            foreach ($nonFefoProducts as $prod) {
                $existingStock = 0;
                if (Schema::hasTable('product_batches')) {
                    $existingStock = (int) DB::table('product_batches')
                        ->where('product_id', $prod->id)
                        ->whereIn('status', ['active', 'near_expiry'])
                        ->where('quantity_remaining', '>', 0)
                        ->where('expiry_date', '>', $today)
                        ->sum('quantity_remaining');
                }

                DB::table('products')
                    ->where('id', $prod->id)
                    ->update([
                        'track_batch_expiry' => false,
                        'stock_quantity' => $existingStock,
                    ]);
            }
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropColumn(['track_batch_expiry', 'stock_quantity']);
        });
    }
};
