'use client';
// app/dashboard/page.jsx — InferPay with Ollama (free, local AI)

import { useState, useEffect, useRef } from 'react';

const COST_PER_INFERENCE = 0.01;

export default function Dashboard() {
  const [walletId, setWalletId]         = useState(null);
  const [walletAddress, setWalletAddress] = useState('');
  const [balance, setBalance]           = useState(null);
  const [loadingWallet, setLoadingWallet] = useState(false);

  const [messages, setMessages]         = useState([]);
  const [input, setInput]               = useState('');
  const [inferring, setInferring]       = useState(false);
  const [error, setError]               = useState('');

  const [transactions, setTransactions] = useState([]);
  const [totalSpent, setTotalSpent]     = useState(0);
  const [inferenceCount, setInferenceCount] = useState(0);

  // Ollama health
  const [ollamaStatus, setOllamaStatus] = useState(null); // null | 'checking' | 'ok' | 'error'
  const [ollamaError, setOllamaError]   = useState('');
  const [ollamaModel, setOllamaModel]   = useState('llama3');

  const bottomRef = useRef(null);
  const inputRef  = useRef(null);

  // On mount: restore wallet + check Ollama
  useEffect(() => {
    const saved = localStorage.getItem('inferpay_wallet_id');
    if (saved) {
      setWalletId(saved);
      refreshBalance(saved);
      fetchTransactions(saved);
    }
    checkOllama();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ── Ollama health ──────────────────────────────────────────────────────────

  async function checkOllama() {
    setOllamaStatus('checking');
    try {
      const res  = await fetch('/api/health');
      const data = await res.json();
      if (data.ollama && data.modelAvailable) {
        setOllamaStatus('ok');
        setOllamaModel(data.model);
      } else {
        setOllamaStatus('error');
        setOllamaError(data.error || 'Ollama not ready');
      }
    } catch {
      setOllamaStatus('error');
      setOllamaError('Cannot reach Ollama. Make sure it is running.');
    }
  }

  // ── Wallet helpers ─────────────────────────────────────────────────────────

  async function createWallet() {
    setLoadingWallet(true);
    setError('');
    try {
      const res  = await fetch('/api/wallet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      const { walletId: id, address, initialBalance } = data.data;
      setWalletId(id);
      setWalletAddress(address);
      setBalance(parseFloat(initialBalance));
      localStorage.setItem('inferpay_wallet_id', id);
      setMessages([{ role: 'system', content: `✅ Wallet created on Arc testnet. Starting balance: ${initialBalance} USDC. Each query costs $${COST_PER_INFERENCE} USDC.` }]);
    } catch (err) {
      setError('Failed to create wallet: ' + err.message);
    } finally {
      setLoadingWallet(false);
    }
  }

  async function refreshBalance(id) {
    const wid = id || walletId;
    if (!wid) return;
    try {
      const res  = await fetch(`/api/wallet?walletId=${wid}`);
      const data = await res.json();
      if (data.success) { setBalance(data.data.balance); setWalletAddress(data.data.address); }
    } catch {}
  }

  async function fetchTransactions(id) {
    const wid = id || walletId;
    if (!wid) return;
    try {
      const res  = await fetch(`/api/transactions?walletId=${wid}`);
      const data = await res.json();
      if (data.success) setTransactions(data.data);
    } catch {}
  }

  // ── Inference ──────────────────────────────────────────────────────────────

  async function sendMessage() {
    if (!input.trim() || inferring || !walletId) return;
    if (ollamaStatus !== 'ok') { setError('Ollama is not running. See the banner above.'); return; }

    const userMsg    = input.trim();
    setInput('');
    setError('');

    const newMessages = [...messages, { role: 'user', content: userMsg }];
    setMessages(newMessages);
    setInferring(true);

    const conversationHistory = newMessages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const res  = await fetch('/api/infer', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ walletId, prompt: userMsg, conversationHistory: conversationHistory.slice(0, -1) }),
      });
      const data = await res.json();

      if (!data.success) {
        setMessages((prev) => [...prev, { role: 'system', content: '⚠️ ' + data.error }]);
        return;
      }

      const { response, model, payment, tokenUsage, balanceAfter, latencyMs } = data.data;

      setMessages((prev) => [...prev, { role: 'assistant', content: response, meta: { payment, tokenUsage, latencyMs, model } }]);
      setBalance(balanceAfter);
      setTotalSpent((s) => s + payment.amount);
      setInferenceCount((c) => c + 1);
      setTransactions((prev) => [{
        id: payment.transferId, status: payment.status,
        amount: payment.amount.toFixed(2), currency: 'USDC',
        chain: 'ARC', transactionHash: payment.transactionHash,
        createDate: new Date().toISOString(),
      }, ...prev]);
    } catch (err) {
      setError(err.message);
    } finally {
      setInferring(false);
      inputRef.current?.focus();
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  const canSend = walletId && !inferring && input.trim() && ollamaStatus === 'ok';

  return (
    <div style={{ display: 'flex', height: '100vh', fontFamily: 'system-ui, sans-serif', background: '#0f0f11', color: '#e8e6e1' }}>

      {/* ── Sidebar ── */}
      <aside style={{ width: 280, borderRight: '1px solid #2a2a30', display: 'flex', flexDirection: 'column', padding: 20, gap: 16 }}>

        {/* Logo */}
        <div>
          <div style={{ fontSize: 22, fontWeight: 700, color: '#a78bfa' }}>⚡ InferPay</div>
          <div style={{ fontSize: 12, color: '#6b6b7a', marginTop: 2 }}>Pay-per-inference · USDC on Arc</div>
        </div>

        {/* Ollama status */}
        <OllamaStatus status={ollamaStatus} error={ollamaError} model={ollamaModel} onRetry={checkOllama} />

        {/* Wallet */}
        <div style={{ background: '#18181f', borderRadius: 12, padding: 16, border: '1px solid #2a2a30' }}>
          <div style={{ fontSize: 11, color: '#6b6b7a', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>Wallet (Arc testnet)</div>
          {walletId ? (
            <>
              <div style={{ fontSize: 28, fontWeight: 700, color: balance < 0.05 ? '#f87171' : '#34d399' }}>
                ${balance?.toFixed(4) ?? '—'} <span style={{ fontSize: 14, color: '#6b6b7a' }}>USDC</span>
              </div>
              {balance < 0.05 && <div style={{ fontSize: 12, color: '#f87171', marginTop: 2 }}>Low balance</div>}

              {walletAddress && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 10, color: '#6b6b7a', marginBottom: 3 }}>WALLET ADDRESS</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#0f0f11', borderRadius: 6, padding: '6px 8px', border: '1px solid #2a2a30' }}>
                    <span style={{ fontSize: 10, color: '#a0a0b0', flex: 1, wordBreak: 'break-all', fontFamily: 'monospace' }}>
                      {walletAddress}
                    </span>
                    <button
                      onClick={() => { navigator.clipboard.writeText(walletAddress); alert('Copied!'); }}
                      title="Copy address"
                      style={{ background: '#2a2a30', border: 'none', borderRadius: 4, cursor: 'pointer', color: '#a78bfa', fontSize: 14, padding: '2px 6px', flexShrink: 0 }}
                    >📋</button>
                  </div>
                </div>
              )}

              <button onClick={() => refreshBalance()} style={sideBtn()}>↻ Refresh balance</button>
            </>
          ) : (
            <button onClick={createWallet} disabled={loadingWallet} style={sideBtn('#7c3aed', true)}>
              {loadingWallet ? 'Creating...' : '+ Create Testnet Wallet'}
            </button>
          )}
        </div>

        {/* Session stats */}
        {inferenceCount > 0 && (
          <div style={{ background: '#18181f', borderRadius: 12, padding: 16, border: '1px solid #2a2a30' }}>
            <div style={{ fontSize: 11, color: '#6b6b7a', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>Session stats</div>
            <StatRow label="Queries" value={inferenceCount} />
            <StatRow label="USDC spent" value={`$${totalSpent.toFixed(4)}`} />
            <StatRow label="Cost/query" value={`$${COST_PER_INFERENCE}`} />
          </div>
        )}

        {/* Tx log */}
        <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 11, color: '#6b6b7a', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Transaction log</div>
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
            {transactions.length === 0
              ? <div style={{ fontSize: 12, color: '#6b6b7a' }}>No transactions yet</div>
              : transactions.map((tx) => <TxRow key={tx.id} tx={tx} />)
            }
          </div>
        </div>

        <div style={{ fontSize: 11, color: '#6b6b7a', display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 8, height: 8, background: '#34d399', borderRadius: '50%', display: 'inline-block' }} />
          Circle USDC · Arc Testnet
        </div>
      </aside>

      {/* ── Main chat ── */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

        {/* Header */}
        <div style={{ padding: '14px 24px', borderBottom: '1px solid #2a2a30', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <span style={{ fontSize: 14, color: '#a78bfa', fontWeight: 600 }}>AI Agent</span>
            <span style={{ fontSize: 13, color: '#6b6b7a', marginLeft: 10 }}>
              {ollamaStatus === 'ok' ? `${ollamaModel} via Ollama` : 'Ollama (local)'}
            </span>
          </div>
          <div style={{ fontSize: 12, color: '#6b6b7a' }}>
            ${COST_PER_INFERENCE} USDC per query · settled on <strong style={{ color: '#a78bfa' }}>Arc</strong>
          </div>
        </div>

        {/* Messages */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {messages.length === 0 && (
            <div style={{ textAlign: 'center', marginTop: 60 }}>
              <div style={{ fontSize: 48 }}>⚡</div>
              <div style={{ fontSize: 20, fontWeight: 600, color: '#a78bfa', marginTop: 10 }}>InferPay Agent</div>
              <div style={{ fontSize: 14, color: '#6b6b7a', marginTop: 8, maxWidth: 400, margin: '8px auto 0' }}>
                Free local AI (Ollama) + real USDC payments on Arc.<br />
                Each response costs <strong style={{ color: '#e8e6e1' }}>${COST_PER_INFERENCE} USDC</strong>.
              </div>
              {!walletId && <div style={{ marginTop: 16, fontSize: 13, color: '#f59e0b' }}>← Create a testnet wallet to begin</div>}
              {ollamaStatus === 'error' && <div style={{ marginTop: 12, fontSize: 13, color: '#f87171' }}>⚠ Ollama is not running — see sidebar</div>}
            </div>
          )}

          {messages.map((msg, i) => <MessageBubble key={i} msg={msg} />)}

          {inferring && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Avatar bg="#7c3aed">A</Avatar>
              <div style={{ background: '#18181f', borderRadius: 12, padding: '12px 16px', border: '1px solid #2a2a30' }}>
                <TypingDots />
                <div style={{ fontSize: 11, color: '#6b6b7a', marginTop: 5 }}>
                  Charging ${COST_PER_INFERENCE} USDC on Arc · running Ollama…
                </div>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {error && (
          <div style={{ margin: '0 24px 8px', padding: '10px 16px', background: '#2d1515', border: '1px solid #7f1d1d', borderRadius: 8, fontSize: 13, color: '#f87171' }}>
            {error}
          </div>
        )}

        {/* Input */}
        <div style={{ padding: '16px 24px', borderTop: '1px solid #2a2a30' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                !walletId ? 'Create a wallet first…'
                : ollamaStatus !== 'ok' ? 'Waiting for Ollama…'
                : 'Ask anything… (Enter to send)'
              }
              disabled={!walletId || inferring}
              rows={2}
              style={{
                flex: 1, background: '#18181f', border: '1px solid #2a2a30', borderRadius: 10,
                padding: '12px 16px', color: '#e8e6e1', fontSize: 14, resize: 'none', outline: 'none',
                fontFamily: 'inherit', opacity: (!walletId || inferring) ? 0.4 : 1,
              }}
            />
            <button
              onClick={sendMessage}
              disabled={!canSend}
              style={{
                background: canSend ? '#7c3aed' : '#2a2a30',
                color: '#fff', border: 'none', borderRadius: 10, padding: '12px 20px',
                fontSize: 14, cursor: canSend ? 'pointer' : 'not-allowed', fontWeight: 600,
              }}
            >
              {inferring ? '…' : '⚡ Send'}
            </button>
          </div>
          <div style={{ fontSize: 11, color: '#6b6b7a', marginTop: 5, textAlign: 'right' }}>
            Deducts ${COST_PER_INFERENCE} USDC from your Arc wallet per message
          </div>
        </div>
      </main>
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function OllamaStatus({ status, error, model, onRetry }) {
  const configs = {
    checking: { bg: '#1a1a10', border: '#3a3a20', dot: '#f59e0b', text: 'Checking Ollama…' },
    ok:       { bg: '#0d1f14', border: '#1a3a24', dot: '#34d399', text: `Ollama ready · ${model}` },
    error:    { bg: '#1f0d0d', border: '#3a1a1a', dot: '#f87171', text: error },
    null:     { bg: '#18181f', border: '#2a2a30', dot: '#6b6b7a', text: 'Ollama status unknown' },
  };
  const c = configs[status] || configs[null];
  return (
    <div style={{ background: c.bg, border: `1px solid ${c.border}`, borderRadius: 10, padding: '10px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 8, height: 8, background: c.dot, borderRadius: '50%', flexShrink: 0 }} />
        <span style={{ fontSize: 12, color: '#e8e6e1', flex: 1 }}>{c.text}</span>
        {status === 'error' && (
          <button onClick={onRetry} style={{ fontSize: 11, color: '#a78bfa', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>retry</button>
        )}
      </div>
      {status === 'error' && (
        <div style={{ fontSize: 11, color: '#6b6b7a', marginTop: 6, lineHeight: 1.5 }}>
          Run: <code style={{ color: '#f59e0b' }}>ollama serve</code> then{' '}
          <code style={{ color: '#f59e0b' }}>ollama pull llama3</code>
        </div>
      )}
    </div>
  );
}

function MessageBubble({ msg }) {
  const isUser   = msg.role === 'user';
  const isSystem = msg.role === 'system';
  if (isSystem) return (
    <div style={{ textAlign: 'center', fontSize: 12, color: '#6b6b7a', padding: '6px 14px', background: '#18181f', borderRadius: 20, border: '1px solid #2a2a30', alignSelf: 'center' }}>
      {msg.content}
    </div>
  );
  return (
    <div style={{ display: 'flex', gap: 10, flexDirection: isUser ? 'row-reverse' : 'row', alignItems: 'flex-start' }}>
      <Avatar bg={isUser ? '#2563eb' : '#7c3aed'}>{isUser ? 'U' : 'A'}</Avatar>
      <div style={{ maxWidth: '70%' }}>
        <div style={{
          background: isUser ? '#1e3a5f' : '#18181f',
          border: `1px solid ${isUser ? '#2563eb44' : '#2a2a30'}`,
          borderRadius: 12, padding: '12px 16px', fontSize: 14, lineHeight: 1.6,
          whiteSpace: 'pre-wrap', wordBreak: 'break-word',
        }}>
          {msg.content}
        </div>
        {msg.meta && (
          <div style={{ display: 'flex', gap: 10, marginTop: 5, fontSize: 11, color: '#6b6b7a', flexWrap: 'wrap' }}>
            <span>💸 ${msg.meta.payment.amount.toFixed(4)} USDC</span>
            <span>🔗 {msg.meta.payment.chain}</span>
            <span>🤖 {msg.meta.model}</span>
            <span>📊 {msg.meta.tokenUsage?.outputTokens} tokens</span>
            <span>⏱ {msg.meta.latencyMs}ms</span>
          </div>
        )}
      </div>
    </div>
  );
}

function TxRow({ tx }) {
  const color = tx.status === 'complete' ? '#34d399' : tx.status === 'failed' ? '#f87171' : '#f59e0b';
  return (
    <div style={{ background: '#13131a', borderRadius: 8, padding: '7px 10px', border: '1px solid #2a2a30', fontSize: 11 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>-${tx.amount} {tx.currency}</span>
        <span style={{ color, textTransform: 'capitalize' }}>{tx.status}</span>
      </div>
      <div style={{ color: '#6b6b7a', marginTop: 2 }}>{tx.chain} · {new Date(tx.createDate).toLocaleTimeString()}</div>
    </div>
  );
}

function StatRow({ label, value }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 5 }}>
      <span style={{ color: '#6b6b7a' }}>{label}</span>
      <span style={{ color: '#e8e6e1', fontWeight: 500 }}>{value}</span>
    </div>
  );
}

function Avatar({ bg, children }) {
  return (
    <div style={{ width: 32, height: 32, borderRadius: '50%', background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, flexShrink: 0 }}>
      {children}
    </div>
  );
}

function TypingDots() {
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      {[0,1,2].map((i) => (
        <span key={i} style={{ width: 6, height: 6, background: '#a78bfa', borderRadius: '50%', display: 'inline-block', animation: `bounce 1.2s ${i*0.2}s infinite ease-in-out` }} />
      ))}
      <style>{`@keyframes bounce{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-6px)}}`}</style>
    </div>
  );
}

function sideBtn(bg = '#2a2a30', primary = false) {
  return { width: '100%', marginTop: 8, padding: '8px 12px', background: bg, color: primary ? '#fff' : '#a0a0b0', border: `1px solid ${primary ? bg : '#3a3a46'}`, borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 500 };
}
