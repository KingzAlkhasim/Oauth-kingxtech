import { test } from 'node:test';
import assert from 'node:assert/strict';

for (const key of ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY']) process.env[key] ||= 'test';
process.env.SUPABASE_URL ||= 'https://example.supabase.co';

test('the AI is never given a command tool, and cannot run one by name', async () => {
  const { toolsForContext, runTool } = await import('../src/services/agentTools');
  const contexts = [{ userId: 'u' }, { userId: 'u', publicApi: true }, { userId: 'u', projectId: 'p' }, { userId: 'u', projectId: 'p', readOnly: true }];
  for (const ctx of contexts) assert.ok(!toolsForContext(ctx).some((t) => t.name === 'executeTerminalCommand'));
  assert.deepEqual(toolsForContext({ userId: 'u', publicApi: true }), []);

  const { step } = await runTool('executeTerminalCommand', { command: 'ls' }, { userId: 'u', projectId: 'p' });
  assert.equal(step.status, 'error');
});
