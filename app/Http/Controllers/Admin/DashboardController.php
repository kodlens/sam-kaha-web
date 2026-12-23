<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function index(Request $request): Response
    {
        $todaySales = (float) Transaction::whereDate('created_at', now()->toDateString())
            ->where('status', 'completed')
            // Money collected: exchange credit from returns is not new revenue.
            ->sum(\Illuminate\Support\Facades\DB::raw('total_amount - return_credit_amount'));

        return Inertia::render('admin/dashboard', [
            'metrics' => [
                'totalCashiers' => User::where('role', 'cashier')->count(),
                'totalProducts' => Product::count(),
                'nearExpiryCount' => ProductBatch::nearExpiry(90)->count(),
                'todaySales' => round($todaySales, 2),
            ],
            'recentShifts' => [],
        ]);
    }
}
