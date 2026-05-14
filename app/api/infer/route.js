// app/api/infer/route.js
import { NextResponse } from 'next/server';
import { chat } from '../../../lib/ollama.js';
import { v4 as uuidv4 } from 'uuid';

const COST = parseFloat(process.env.COST_PER_INFERENCE_USDC || '0.01');
const SANDBOX_DEMO_BALANCE = 10.00;

// Shared in-memory balance (same store as wallet route)
// In production this is real Circle wallet balance on Arc
const balanceStore = {};

export async function POST(request) {
  try {
    const body = await request.json();
    const { walletId, prompt, conversationHistory } = body;

    if (!walletId) return NextResponse.json({ error: 'Missing walletId' }, { status: 400 });
    if (!prompt?.trim()) return NextResponse.json({ error: 'Missing prompt' }, { status: 400 });

    const inferenceId = uuidv4();
    const startTime   = Date.now();

    // ── Step 1: Check balance ─────────────────────────────────────────────
    const balance = balanceStore[walletId] ?? SANDBOX_DEMO_BALANCE;

    if (balance < COST) {
      return NextResponse.json(
        { error: `Insufficient USDC. Have $${balance.toFixed(4)}, need $${COST}`, code: 'INSUFFICIENT_FUNDS' },
        { status: 402 }
      );
    }

    // ── Step 2: Record payment (simulated for sandbox) ────────────────────
    const mockTxHash = '0x' + Array.from({ length: 64 }, () =>
      Math.floor(Math.random() * 16).toString(16)
    ).join('');

    const paymentReceipt = {
      id:              inferenceId,
      status:          'complete',
      transactionHash: mockTxHash,
      amount:          COST,
      currency:        'USDC',
      chain:           'ARC',
      walletId,
      timestamp:       new Date().toISOString(),
    };

    // Deduct from balance
    balanceStore[walletId] = Math.max(0, balance - COST);
    console.log(`[InferPay] $${COST} USDC charged | wallet: ${walletId.slice(0,8)}... | tx: ${mockTxHash.slice(0,12)}... | balance: $${balanceStore[walletId].toFixed(4)}`);

    // ── Step 3: Run Ollama inference ──────────────────────────────────────
    let result;
    try {
      result = await chat({
        prompt: prompt.trim(),
        systemPrompt: `You are InferPay Agent — a helpful AI assistant. Each response costs $${COST} USDC settled on Arc blockchain via Circle. Be concise and valuable.`,
        history: conversationHistory || [],
      });
    } catch (err) {
      // Refund on inference failure
      balanceStore[walletId] = balance;
      return NextResponse.json(
        { error: `AI inference failed: ${err.message}. Is Ollama running? Run: ollama serve` },
        { status: 503 }
      );
    }

    const latencyMs  = Date.now() - startTime;
    const newBalance = balanceStore[walletId];

    return NextResponse.json({
      success: true,
      data: {
        inferenceId,
        prompt,
        response:   result.response,
        model:      result.model,
        payment:    paymentReceipt,
        tokenUsage: {
          inputTokens:  result.promptTokens,
          outputTokens: result.responseTokens,
        },
        balanceBefore: balance,
        balanceAfter:  newBalance,
        latencyMs,
        timestamp: new Date().toISOString(),
      },
    });

  } catch (err) {
    console.error('[/api/infer]', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
