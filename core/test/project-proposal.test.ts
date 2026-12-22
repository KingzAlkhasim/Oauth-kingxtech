import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ||= 'https://example.supabase.co';
for (const key of ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY']) process.env[key] ||= 'test';

test('project proposals: offered only in the signed-in Build chat, and cleaned', async () => {
  const { toolsForContext, cleanProjectProposal, projectProposalFrom, runTool } = await import('../src/services/agentTools');
  const names = (ctx: Parameters<typeof toolsForContext>[0]) => toolsForContext(ctx).map((t) => t.name);
  assert.ok(names({ userId: 'u' }).includes('proposeProject'));
  assert.ok(names({ userId: 'u', projectId: 'p' }).includes('proposeProject'));
  assert.ok(!names({ userId: 'u', publicApi: true }).includes('proposeProject'));
  assert.ok(!names({ userId: 'u', projectId: 'p', readOnly: true }).includes('proposeProject'));

  assert.equal(cleanProjectProposal({ name: '   ' }), null);
  assert.equal(cleanProjectProposal({ name: 'x'.repeat(90) })!.name.length, 60);

  const { step, result } = await runTool('proposeProject', { name: '  My\n Shop ', description: 'Sells cloth.' }, { userId: 'u' });
  assert.equal(step.status, 'ok');
  assert.equal((result as { created: boolean }).created, false);
  assert.deepEqual(projectProposalFrom([step]), { name: 'My Shop', description: 'Sells cloth.' });

  const blocked = await runTool('proposeProject', { name: 'A' }, { userId: 'u', publicApi: true });
  assert.equal(projectProposalFrom([blocked.step]), null);
});
