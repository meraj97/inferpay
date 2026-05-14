// lib/circle.js
// Circle API client — Developer Controlled Wallets

import { initiateDeveloperControlledWalletsClient } from "@circle-fin/developer-controlled-wallets";

const client = initiateDeveloperControlledWalletsClient({
  apiKey: process.env.CIRCLE_API_KEY,
  entitySecret: process.env.CIRCLE_ENTITY_SECRET,
});

// ─── Wallets ──────────────────────────────────────────────────────────────────

export async function createWallet(userId) {
  const walletSetId = process.env.CIRCLE_WALLET_SET_ID;
  const response = await client.createWallets({
    walletSetId,
    blockchains: ["ARC-TESTNET"],
    count: 1,
    accountType: "EOA",
    metadata: [{ name: `InferPay user wallet - ${userId}`, refId: userId }],
  });
  const wallet = response.data?.wallets?.[0];
  if (!wallet) throw new Error("Wallet creation failed");
  return wallet;
}

export async function getWallet(walletId) {
  const response = await client.getWallet({ id: walletId });
  return response.data?.wallet;
}

export async function getUSDCBalance(walletId) {
  const response = await client.getWalletTokenBalance({ id: walletId });
  const balances = response.data?.tokenBalances || [];
  const usdc = balances.find((b) => b.token?.symbol === "USDC");
  return usdc ? parseFloat(usdc.amount) : 0;
}

// ─── Transfers ────────────────────────────────────────────────────────────────

export async function chargeForInference(fromWalletId, amountUSDC, inferenceId) {
  const USDC_CONTRACT = '0x09Bc4E0D864854c6aFB6eB9A9cdF58aC190D0dF9';
  const recipient = process.env.AGENT_WALLET_ADDRESS;
  const amount = BigInt(Math.round(amountUSDC * 1_000_000));

  const transferSelector = '0xa9059cbb';
  const paddedAddress = recipient.replace('0x', '').padStart(64, '0');
  const paddedAmount = amount.toString(16).padStart(64, '0');
  const calldata = transferSelector + paddedAddress + paddedAmount;

  // idempotencyKey must be valid UUID
  const { v4: uuidv4 } = await import('uuid');
  const idempotencyKey = uuidv4();

  const response = await client.createContractExecutionTransaction({
    walletId:        fromWalletId,
    contractAddress: USDC_CONTRACT,
    callData:        calldata,
    idempotencyKey:  idempotencyKey,
    fee: {
      type:   'level',
      config: { feeLevel: 'MEDIUM' },
    },
  });

  const tx = response.data?.transaction;
  if (!tx) throw new Error('Transaction creation failed');
  return tx;
}

export async function getTransactions(walletId) {
  const response = await client.listTransactions({ walletIds: [walletId] });
  return response.data?.transactions || [];
}

// ─── Faucet (sandbox only) ────────────────────────────────────────────────────

export async function requestTestnetUSDC(walletId) {
  // ARC-TESTNET এ faucet থেকে USDC নিতে হয়
  // https://faucet.circle.com
  console.log("Visit https://faucet.circle.com to get testnet USDC for wallet:", walletId);
  return null;
}

export async function fundSandboxWallet(toWalletId) {
  return requestTestnetUSDC(toWalletId);
}