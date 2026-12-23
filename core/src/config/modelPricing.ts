export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
  cacheCreationInputTokens?: number;
}
export interface ModelPrice {
  inputUsdPerMTok: number;
  outputUsdPerMTok: number;
  cachedInputUsdPerMTok?: number;
  cacheWriteUsdPerMTok?: number;
  verified: boolean;
}
const HIGH_UNVERIFIED_PRICE = { inputUsdPerMTok: 25, outputUsdPerMTok: 100, cachedInputUsdPerMTok: 25, cacheWriteUsdPerMTok: 100, verified: false } as const;
// Free models cost KingxTech nothing today. On paid plans they still use a little of the allowance,
// priced well below every paid model so they never drain it faster.
const FREE_MODEL_USAGE = { inputUsdPerMTok: 0.25, outputUsdPerMTok: 1, cachedInputUsdPerMTok: 0.25, cacheWriteUsdPerMTok: 0.25, verified: true } as const;
export const MODEL_PRICING: Record<string, ModelPrice> = {
  qwen: { ...FREE_MODEL_USAGE },
  llama: { ...FREE_MODEL_USAGE },
  nemotron: { ...FREE_MODEL_USAGE },
  deepseek: { ...FREE_MODEL_USAGE },
  gemma: { ...FREE_MODEL_USAGE },

  // Official Google Gemini API pricing, checked 2026-10-13: https://ai.google.dev/gemini-api/docs/pricing
  // Standard paid-tier rates through 2026-12-31; Google's page lists increases beginning 2027-01-01.
  flash: { inputUsdPerMTok: 0.75, outputUsdPerMTok: 3.75, cachedInputUsdPerMTok: 0.075, verified: true },
  flash37: { inputUsdPerMTok: 0.75, outputUsdPerMTok: 3.75, cachedInputUsdPerMTok: 0.075, verified: true },
  flashlite: { inputUsdPerMTok: 0.3, outputUsdPerMTok: 2.5, cachedInputUsdPerMTok: 0.03, verified: true },
  pro: { inputUsdPerMTok: 4, outputUsdPerMTok: 18, cachedInputUsdPerMTok: 0.4, verified: true },

  // Official Anthropic Claude API pricing, checked 2026-10-13: https://platform.claude.com/docs/en/about-claude/pricing
  // Cache-write rates use the requested standard 5-minute cache-write prices (1.25x input except where noted by Anthropic).
  fable: { inputUsdPerMTok: 10, outputUsdPerMTok: 50, cachedInputUsdPerMTok: 0.25, cacheWriteUsdPerMTok: 12.5, verified: true },
  fable52: { inputUsdPerMTok: 8, outputUsdPerMTok: 40, cachedInputUsdPerMTok: 0.2, cacheWriteUsdPerMTok: 10, verified: true },
  opus: { inputUsdPerMTok: 4, outputUsdPerMTok: 20, cachedInputUsdPerMTok: 0.2, cacheWriteUsdPerMTok: 5, verified: true },
  opus5: { inputUsdPerMTok: 5, outputUsdPerMTok: 25, cachedInputUsdPerMTok: 0.5, cacheWriteUsdPerMTok: 6.25, verified: true },
  sonnet: { inputUsdPerMTok: 2, outputUsdPerMTok: 10, cachedInputUsdPerMTok: 0.1, cacheWriteUsdPerMTok: 2.5, verified: true },
  sonnet5: { inputUsdPerMTok: 2, outputUsdPerMTok: 10, cachedInputUsdPerMTok: 0.2, cacheWriteUsdPerMTok: 2.5, verified: true },
  haiku: { inputUsdPerMTok: 1, outputUsdPerMTok: 5, cachedInputUsdPerMTok: 0.1, cacheWriteUsdPerMTok: 1.25, verified: true },

  // Official OpenAI API pricing, checked 2026-10-13: https://openai.com/api/pricing/
  sol: { inputUsdPerMTok: 5, outputUsdPerMTok: 30, cachedInputUsdPerMTok: 0.5, verified: true },
  terra: { inputUsdPerMTok: 2, outputUsdPerMTok: 12, cachedInputUsdPerMTok: 0.2, verified: true },
  luna: { inputUsdPerMTok: 0.2, outputUsdPerMTok: 1.2, cachedInputUsdPerMTok: 0.02, verified: true },

  // Added 2026-12-22 from the providers' published list prices (standard tier).
  sonnet56: { inputUsdPerMTok: 2, outputUsdPerMTok: 10, cachedInputUsdPerMTok: 0.1, cacheWriteUsdPerMTok: 2.5, verified: true },
  opus56: { inputUsdPerMTok: 4, outputUsdPerMTok: 20, cachedInputUsdPerMTok: 0.2, cacheWriteUsdPerMTok: 5, verified: true },
  gpt63: { inputUsdPerMTok: 8, outputUsdPerMTok: 40, cachedInputUsdPerMTok: 0.4, cacheWriteUsdPerMTok: 10, verified: true },
  helium: { inputUsdPerMTok: 1.5, outputUsdPerMTok: 7.5, cachedInputUsdPerMTok: 0.075, verified: true },
  hydrogen: { inputUsdPerMTok: 1.5, outputUsdPerMTok: 7.5, cachedInputUsdPerMTok: 0.075, verified: true },
  neon: { inputUsdPerMTok: 3, outputUsdPerMTok: 15, cachedInputUsdPerMTok: 0.15, verified: true },
  carbon: { inputUsdPerMTok: 4, outputUsdPerMTok: 20, cachedInputUsdPerMTok: 0.2, verified: true },

  // No confirmed official published price for these configured model IDs as of 2026-10-13.
  gpt6sol: { ...HIGH_UNVERIFIED_PRICE },
  gpt6luna: { ...HIGH_UNVERIFIED_PRICE },
  gpt55: { ...HIGH_UNVERIFIED_PRICE },
  gpt54: { ...HIGH_UNVERIFIED_PRICE },
  gpt54mini: { ...HIGH_UNVERIFIED_PRICE },
  gpt53codex: { ...HIGH_UNVERIFIED_PRICE },
};
export function computeCostUsd(modelCode: string, usage: TokenUsage): number {
  const p = MODEL_PRICING[modelCode] ?? HIGH_UNVERIFIED_PRICE;
  const input = Math.max(0, usage.inputTokens || 0);
  const output = Math.max(0, usage.outputTokens || 0);
  const cached = Math.min(input, Math.max(0, usage.cachedInputTokens || 0));
  const cacheWrite = Math.min(Math.max(0, input - cached), Math.max(0, usage.cacheCreationInputTokens || 0));
  const normalInput = Math.max(0, input - cached - cacheWrite);
  // Missing cache-write pricing is treated conservatively as 2x normal input pricing.
  const cacheWriteRate = p.cacheWriteUsdPerMTok ?? p.inputUsdPerMTok * 2;
  const value = (
    normalInput * p.inputUsdPerMTok +
    cached * (p.cachedInputUsdPerMTok ?? p.inputUsdPerMTok) +
    cacheWrite * cacheWriteRate +
    output * p.outputUsdPerMTok
  ) / 1_000_000;
  return Math.round(value * 1_000_000) / 1_000_000;
}
