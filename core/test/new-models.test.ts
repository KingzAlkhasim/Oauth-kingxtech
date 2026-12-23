import test from 'node:test';
import assert from 'node:assert/strict';
import { REGISTRY } from '../src/services/modelRegistry';
import { MODEL_PRICING } from '../src/config/modelPricing';
import { createOpenAIResponsesAgent } from '../src/services/providers/openaiResponses';

test('new models are listed with a verified price', () => {
  for (const code of ['sonnet56', 'opus56', 'gpt63', 'helium', 'hydrogen', 'neon', 'carbon', 'fable52']) {
    assert.ok(REGISTRY.find((m) => m.code === code), code);
    assert.equal(MODEL_PRICING[code]?.verified, true, code);
  }
  assert.equal(REGISTRY.find((m) => m.code === 'gpt63')?.minTier, 'pro_plus');
});

test('the Responses API loop runs a tool and returns the answer with its usage', async () => {
  const requests: any[] = [];
  const replies = [
    { output: [{ type: 'reasoning' }, { type: 'function_call', call_id: 'c1', name: 'noSuchTool', arguments: '{}' }], usage: { input_tokens: 10, output_tokens: 2 } },
    { output: [{ type: 'message', content: [{ type: 'output_text', text: 'Done.' }] }], usage: { input_tokens: 12, output_tokens: 3 } },
  ];
  const client = { responses: { create: async (body: any) => { requests.push(structuredClone(body)); return replies[requests.length - 1]; } } };
  const run = createOpenAIResponsesAgent(client as any);
  const result = await run({ modelId: 'gpt-6.3-astra', history: [], prompt: 'hi', tools: [], ctx: { userId: undefined, projectId: undefined } as any });
  assert.equal(result.text, 'Done.');
  assert.equal(result.inputTokens, 22);
  assert.equal(result.outputTokens, 5);
  assert.equal(requests[0].store, false);
  assert.ok(requests[1].input.some((i: any) => i.type === 'function_call_output' && i.call_id === 'c1'));
});
