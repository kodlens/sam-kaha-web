<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SalesReturn extends Model
{
    protected $fillable = [
        'return_number',
        'original_transaction_id',
        'exchange_transaction_id',
        'cashier_id',
        'cashier_shift_id',
        'total_credit',
        'reason',
    ];

    protected $casts = [
        'total_credit' => 'decimal:2',
    ];

    public function originalTransaction(): BelongsTo
    {
        return $this->belongsTo(Transaction::class, 'original_transaction_id');
    }

    public function exchangeTransaction(): BelongsTo
    {
        return $this->belongsTo(Transaction::class, 'exchange_transaction_id');
    }

    public function cashier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'cashier_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(SalesReturnItem::class);
    }
}
