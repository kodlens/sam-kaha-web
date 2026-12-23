<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SalesReturnItem extends Model
{
    protected $fillable = [
        'sales_return_id',
        'transaction_item_id',
        'product_id',
        'product_batch_id',
        'unit_of_measure_id',
        'quantity',
        'quantity_in_base_units',
        'unit_credit',
        'credit_amount',
        'disposition',
    ];

    protected $casts = [
        'quantity' => 'integer',
        'quantity_in_base_units' => 'integer',
        'unit_credit' => 'decimal:2',
        'credit_amount' => 'decimal:2',
    ];

    public function salesReturn(): BelongsTo
    {
        return $this->belongsTo(SalesReturn::class);
    }

    public function transactionItem(): BelongsTo
    {
        return $this->belongsTo(TransactionItem::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function unitOfMeasure(): BelongsTo
    {
        return $this->belongsTo(UnitOfMeasure::class, 'unit_of_measure_id');
    }
}
