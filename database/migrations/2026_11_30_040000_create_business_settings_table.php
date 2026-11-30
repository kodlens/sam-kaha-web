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
        Schema::create('business_settings', function (Blueprint $table) {
            $table->id();
            $table->string('business_name', 120)->default('SamPOS');
            $table->string('business_tagline', 160)->nullable()->default('Pharmacy & Convenience POS');
            $table->timestamps();
        });

        DB::table('business_settings')->insert([
            'business_name' => 'SamPOS',
            'business_tagline' => 'Pharmacy & Convenience POS',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('business_settings');
    }
};
