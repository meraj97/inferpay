// app/api/health/route.js
// GET /api/health — checks Ollama is running and model is available

import { NextResponse } from 'next/server';
import { healthCheck } from '../../../lib/ollama.js';

export async function GET() {
  const model = process.env.OLLAMA_MODEL || 'llama3';
  const result = await healthCheck(model);

  return NextResponse.json({
    ollama: result.ok,
    modelAvailable: result.modelAvailable ?? false,
    models: result.models,
    error: result.error || null,
    model,
  }, { status: result.ok ? 200 : 503 });
}
