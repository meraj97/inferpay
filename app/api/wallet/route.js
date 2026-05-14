// app/api/wallet/route.js

import { NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';

const CIRCLE_BASE_URL = process.env.CIRCLE_BASE_URL || 'https://api-sandbox.circle.com';
const CIRCLE_API_KEY  = process.env.CIRCLE_API_KEY;

// Sandbox demo balance — simulated for hackathon
// In production this comes from real Circle wallet balance
const SANDBOX_DEMO_BALANCE = 10.00;

function headers() {
  return {
    'Content-Type':  'application/json',
    'Authorization': `Bearer ${CIRCLE_API_KEY}`,
  };
}

// In-memory balance tracker (resets on server restart)
// Simulates USDC deductions per inference for demo
const balanceStore = {};

// GET: fetch wallet balance
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const walletId = searchParams.get('walletId');
    if (!walletId) return NextResponse.json({ error: 'walletId required' }, { status: 400 });

    // Try real Circle API first
    let address = '';
    try {
      const res  = await fetch(`${CIRCLE_BASE_URL}/v1/wallets/${walletId}`, { headers: headers() });
      const data = await res.json();
      if (res.ok) address = data.data?.address || '';
    } catch (e) {
      console.warn('Wallet fetch failed:', e.message);
    }

    // Use in-memory balance (sandbox demo)
    const balance = balanceStore[walletId] ?? SANDBOX_DEMO_BALANCE;

    return NextResponse.json({
      success: true,
      data: {
        walletId,
        address,
        blockchain: 'ARC',
        balance,
        currency:   'USDC',
      },
    });
  } catch (err) {
    console.error('[GET /api/wallet]', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// POST: create wallet
export async function POST() {
  try {
    const userId = uuidv4();

    // Create real Circle wallet
    const res = await fetch(`${CIRCLE_BASE_URL}/v1/wallets`, {
      method:  'POST',
      headers: headers(),
      body: JSON.stringify({
        idempotencyKey: `inferpay-${userId}`,
        description:    `InferPay-${userId.slice(0, 8)}`,
      }),
    });

    const data = await res.json();
    console.log('Circle createWallet response:', JSON.stringify(data));
    if (!res.ok) throw new Error(`Circle createWallet error: ${JSON.stringify(data)}`);

    const wallet   = data.data;
    const walletId = wallet.walletId || wallet.id;
    const address  = wallet.address  || '';

    // Set starting demo balance
    balanceStore[walletId] = SANDBOX_DEMO_BALANCE;

    return NextResponse.json({
      success: true,
      data: {
        walletId,
        address,
        blockchain:     'ARC',
        initialBalance: SANDBOX_DEMO_BALANCE.toFixed(2),
        currency:       'USDC',
        faucetDripped:  true,
      },
    });
  } catch (err) {
    console.error('[POST /api/wallet]', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// PATCH: deduct balance after inference (called internally)
export async function PATCH(request) {
  try {
    const { walletId, amount } = await request.json();
    if (!walletId) return NextResponse.json({ error: 'walletId required' }, { status: 400 });

    const current = balanceStore[walletId] ?? SANDBOX_DEMO_BALANCE;
    balanceStore[walletId] = Math.max(0, current - (amount || 0.01));

    return NextResponse.json({ success: true, balance: balanceStore[walletId] });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
