<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sales_returns', function (Blueprint $table) {
            $table->id();
            $table->string('return_number', 50)->unique();
            $table->foreignId('original_transaction_id')->constrained('transactions')->cascadeOnDelete();
            $table->foreignId('exchange_transaction_id')->nullable()->constrained('transactions')->nullOnDelete();
            $table->foreignId('cashier_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('cashier_shift_id')->nullable()->constrained('cashier_shifts')->nullOnDelete();
            $table->decimal('total_credit', 12, 2)->default(0.00);
            $table->text('reason')->nullable();
            $table->timestamps();
        });

        Schema::create('sales_return_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('sales_return_id')->constrained('sales_returns')->cascadeOnDelete();
            $table->foreignId('transaction_item_id')->constrained('transaction_items')->cascadeOnDelete();
            $table->foreignId('product_id')->constrained('products')->cascadeOnDelete();
            $table->foreignId('product_batch_id')->nullable()->constrained('product_batches')->nullOnDelete();
            $table->foreignId('unit_of_measure_id')->constrained('units_of_measure');
            $table->integer('quantity');
            $table->integer('quantity_in_base_units');
            $table->decimal('unit_credit', 12, 2);
            $table->decimal('credit_amount', 12, 2);
            $table->enum('disposition', ['restock', 'waste'])->default('restock');
            $table->timestamps();
        });

        Schema::table('transactions', function (Blueprint $table) {
            $table->decimal('return_credit_amount', 12, 2)->default(0.00)->after('total_amount');
        });
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->dropColumn('return_credit_amount');
        });
        Schema::dropIfExists('sales_return_items');
        Schema::dropIfExists('sales_returns');
    }
};
