// app/api/transactions/route.js
// GET /api/transactions?walletId=xxx

import { NextResponse } from 'next/server';
import { getTransactions } from '../../../lib/circle.js';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const walletId = searchParams.get('walletId');

    if (!walletId) {
      return NextResponse.json({ error: 'walletId required' }, { status: 400 });
    }

    const transactions = await getTransactions(walletId);

    // Shape the response to what the frontend needs
    const formatted = transactions.map((tx) => ({
      id: tx.id,
      status: tx.status,
      amount: tx.amount?.amount || '0',
      currency: tx.amount?.currency || 'USD',
      chain: tx.destination?.chain || 'ARC',
      transactionHash: tx.transactionHash || null,
      createDate: tx.createDate,
      updateDate: tx.updateDate,
    }));

    return NextResponse.json({ success: true, data: formatted });
  } catch (err) {
    console.error('[GET /api/transactions]', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
