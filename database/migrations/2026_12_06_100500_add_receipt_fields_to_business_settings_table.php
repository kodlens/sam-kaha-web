<?php

use App\Models\BusinessSetting;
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
        Schema::table('business_settings', function (Blueprint $table) {
            $table->string('business_address', 255)->nullable()->default('Maranding Lala')->after('business_tagline');
            $table->string('fda_lto_number', 100)->nullable()->after('business_address');
            $table->string('tin_number', 100)->nullable()->after('fda_lto_number');
            $table->string('receipt_title', 80)->default('Sales Order')->after('tin_number');
            $table->string('receipt_footer_note', 255)->nullable()->default('This serves as your Sales Order.')->after('receipt_title');
            $table->boolean('show_bir_tax_breakdown')->default(false)->after('receipt_footer_note');
        });

        DB::table('business_settings')->update([
            'business_address' => DB::raw("COALESCE(business_address, 'Maranding Lala')"),
            'receipt_title' => DB::raw("COALESCE(NULLIF(receipt_title, ''), 'Sales Order')"),
            'receipt_footer_note' => DB::raw("COALESCE(receipt_footer_note, 'This serves as your Sales Order.')"),
            'show_bir_tax_breakdown' => false,
            'updated_at' => now(),
        ]);

        BusinessSetting::clearCache();
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('business_settings', function (Blueprint $table) {
            $table->dropColumn([
                'business_address',
                'fda_lto_number',
                'tin_number',
                'receipt_title',
                'receipt_footer_note',
                'show_bir_tax_breakdown',
            ]);
        });

        BusinessSetting::clearCache();
    }
};
