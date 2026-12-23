<?php

namespace Database\Seeders;

use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        $this->call([
            UserSeeder::class,
            UnitOfMeasureSeeder::class,
            CategorySeeder::class,
            ProductSeeder::class,
            ProductBatchSeeder::class,
        ]);

        // Demo TST-* products with stock, for POS testing only. Never seed them on live.
        // Run by hand locally with: php artisan db:seed --class=PosTestProductSeeder
        if (app()->environment('local', 'testing')) {
            $this->call(PosTestProductSeeder::class);
        }

        $this->call([
            DiscountTypeSeeder::class,
            CashierShiftSeeder::class,
            TransactionSeeder::class,
        ]);
    }
}
