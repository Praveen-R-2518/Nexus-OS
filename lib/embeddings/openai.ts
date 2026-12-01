import "server-only";

import { AI_MODELS, AiNotConfiguredError, getOpenAiClient, isMockMode } from "@/lib/ai/provider";

/**
 * Server-only OpenAI embeddings wrapper for the knowledge layer (pgvector RAG). Thin wrapper
 * over `lib/ai/provider` — the OpenAI client and default embedding model are centralized there.
 * Default model is text-embedding-3-small (1536 dims). When using text-embedding-3-large we
 * pass `dimensions: 1536` so vectors still match the embeddings.embedding vector(1536) column.
 * column. In mock mode (`AI_PROVIDER=mock` / `OPENAI_API_KEY=mock`), returns deterministic
 * zero-ish vectors so ingest/retrieval tests never need a live key.
 */

function resolveModel(): string {
  return process.env.OPENAI_EMBEDDING_MODEL?.trim() || AI_MODELS.EMBED;
}

/** Deterministic 1536-dim fixture vector derived from the string's length — stable across runs. */
function mockVector(seed: string): number[] {
  const dims = 1536;
  const vec = new Array<number>(dims).fill(0);
  vec[seed.length % dims] = 1;
  return vec;
}

export type EmbedBatchUsage = {
  vectors: number[][];
  inputTokens: number | null;
};

/** Embed a single string. Returns a 1536-dim vector. */
export async function embedText(text: string, signal?: AbortSignal): Promise<number[]> {
  const [vector] = await embedBatch([text], signal);
  return vector;
}

/** Embed many strings in one request. Order of the result matches the input order. */
export async function embedBatch(texts: string[], signal?: AbortSignal): Promise<number[][]> {
  const { vectors } = await embedBatchWithUsage(texts, signal);
  return vectors;
}

/** Same as embedBatch, plus prompt token usage for People cost accounting. */
export async function embedBatchWithUsage(texts: string[], signal?: AbortSignal): Promise<EmbedBatchUsage> {
  if (texts.length === 0) return { vectors: [], inputTokens: 0 };

  if (isMockMode()) {
    return {
      vectors: texts.map(mockVector),
      inputTokens: texts.reduce((sum, text) => sum + text.length, 0),
    };
  }

  const client = getOpenAiClient("embed");
  if (!client) throw new AiNotConfiguredError();

  const model = resolveModel();
  const response = await client.embeddings.create({
    model,
    input: texts,
    // pgvector column is vector(1536); large models must request reduced dimensions.
    dimensions: 1536,
  }, signal ? { signal, maxRetries: 0 } : undefined);
  const promptTokens = response.usage?.prompt_tokens;
  return {
    vectors: response.data.map((d) => d.embedding as number[]),
    inputTokens: typeof promptTokens === "number" ? promptTokens : null,
  };
}
