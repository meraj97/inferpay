// lib/agent.js
// Core agent: charges USDC via Circle, calls Ollama locally, returns response + receipt

import { chat } from './ollama.js';
import { chargeForInference, getUSDCBalance } from './circle.js';
import { v4 as uuidv4 } from 'uuid';

const COST_PER_INFERENCE = parseFloat(process.env.COST_PER_INFERENCE_USDC || '0.01');
const MIN_BALANCE = COST_PER_INFERENCE * 2;

export async function runInference({ walletId, prompt, systemPrompt, conversationHistory = [] }) {
  const inferenceId = uuidv4();
  const startTime = Date.now();

  // Step 1: Balance check
  const balance = await getUSDCBalance(walletId);
  if (balance < MIN_BALANCE) {
    throw new InsufficientFundsError(
      `Insufficient USDC. You have $${balance.toFixed(4)} but need at least $${MIN_BALANCE.toFixed(4)} USDC.`
    );
  }

  // Step 2: Charge wallet (Circle USDC transfer on Arc)
  let paymentReceipt;
  try {
    paymentReceipt = await chargeForInference(walletId, COST_PER_INFERENCE, inferenceId);
  } catch (err) {
    throw new PaymentError(`Payment failed: ${err.message}`);
  }

  // Step 3: Call local Ollama (free, no API key)
  let result;
  try {
    result = await chat({
      prompt,
      systemPrompt:
        systemPrompt ||
        `You are InferPay Agent — a helpful AI assistant running locally via Ollama (Llama 3). Each response costs the user $${COST_PER_INFERENCE} USDC settled on Arc blockchain via Circle. Be concise and high-quality to give users maximum value per inference.`,
      history: conversationHistory,
    });
  } catch (err) {
    throw new InferenceError(`Ollama inference failed after payment: ${err.message}`, paymentReceipt);
  }

  // Step 4: Return result
  const latencyMs = Date.now() - startTime;
  const newBalance = await getUSDCBalance(walletId);

  return {
    inferenceId,
    prompt,
    response: result.response,
    model: result.model,
    payment: {
      transferId: paymentReceipt.id,
      amount: COST_PER_INFERENCE,
      currency: 'USDC',
      chain: 'ARC',
      status: paymentReceipt.status,
      transactionHash: paymentReceipt.transactionHash || null,
    },
    tokenUsage: {
      inputTokens: result.promptTokens,
      outputTokens: result.responseTokens,
    },
    balanceBefore: balance,
    balanceAfter: newBalance,
    latencyMs,
    timestamp: new Date().toISOString(),
  };
}

export class InsufficientFundsError extends Error {
  constructor(message) { super(message); this.name = 'InsufficientFundsError'; this.code = 'INSUFFICIENT_FUNDS'; }
}
export class PaymentError extends Error {
  constructor(message) { super(message); this.name = 'PaymentError'; this.code = 'PAYMENT_FAILED'; }
}
export class InferenceError extends Error {
  constructor(message, paymentReceipt) { super(message); this.name = 'InferenceError'; this.code = 'INFERENCE_FAILED'; this.paymentReceipt = paymentReceipt; }
}
