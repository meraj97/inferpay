// lib/ollama.js
// Ollama API client — free, local, no API key needed
// Docs: https://github.com/ollama/ollama/blob/main/docs/api.md

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const DEFAULT_MODEL = process.env.OLLAMA_MODEL || 'llama3';

/**
 * Send a chat message to local Ollama and get a response.
 *
 * @param {string} prompt - The user's message
 * @param {string} systemPrompt - System instructions for the model
 * @param {Array}  history - Previous messages [{role, content}]
 * @param {string} model - Ollama model name (default: llama3)
 * @returns {{ response: string, model: string, evalDuration: number }}
 */
export async function chat({ prompt, systemPrompt, history = [], model = DEFAULT_MODEL }) {
  const messages = [];

  // Add system prompt as first message
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }

  // Add conversation history
  for (const msg of history) {
    messages.push({ role: msg.role, content: msg.content });
  }

  // Add current user message
  messages.push({ role: 'user', content: prompt });

  const res = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      stream: false,
      options: {
        temperature: 0.7,
        num_predict: 1024,
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Ollama error ${res.status}: ${text}`);
  }

  const data = await res.json();

  return {
    response: data.message?.content || '',
    model: data.model,
    // eval_duration is in nanoseconds — convert to ms
    evalDurationMs: data.eval_duration ? Math.round(data.eval_duration / 1_000_000) : null,
    promptTokens: data.prompt_eval_count || 0,
    responseTokens: data.eval_count || 0,
  };
}

/**
 * Check if Ollama is running and the requested model is available.
 * Returns { ok: boolean, models: string[], error?: string }
 */
export async function healthCheck(model = DEFAULT_MODEL) {
  try {
    const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
    if (!res.ok) return { ok: false, models: [], error: 'Ollama not reachable' };

    const data = await res.json();
    const models = (data.models || []).map((m) => m.name);
    const modelAvailable = models.some((m) => m.startsWith(model));

    return {
      ok: true,
      models,
      modelAvailable,
      error: modelAvailable ? null : `Model "${model}" not pulled. Run: ollama pull ${model}`,
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      error: `Cannot connect to Ollama at ${OLLAMA_BASE_URL}. Is it running? Run: ollama serve`,
    };
  }
}

/**
 * Pull a model if not already available (triggers download).
 */
export async function pullModel(model = DEFAULT_MODEL) {
  const res = await fetch(`${OLLAMA_BASE_URL}/api/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: model, stream: false }),
  });
  if (!res.ok) throw new Error(`Failed to pull model: ${await res.text()}`);
  return await res.json();
}
