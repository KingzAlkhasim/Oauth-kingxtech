import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNFINISHED_SENTENCE, isUnfinishedReply, withProgressNote, splitProgressNote, raceTimeLimit } from '../src/services/agentProgress';

test('an unfinished job keeps a note of the work, hidden from the person', () => {
  const reply = 'So far:\n- Wrote index.html\n\n' + UNFINISHED_SENTENCE;
  assert.ok(isUnfinishedReply(reply));
  assert.ok(!isUnfinishedReply('All done.'));
  const saved = withProgressNote(reply, [
    { tool: 'writeProjectFile', args: { path: 'index.html' }, status: 'ok', summary: '' },
    { tool: 'writeProjectFile', args: { path: 'broken.css' }, status: 'error', summary: '' },
  ]);
  assert.match(saved, /Files already written: index\.html\n/);
  assert.doesNotMatch(saved, /broken\.css/);
  assert.deepEqual(splitProgressNote(saved), { text: reply, unfinished: true });
  assert.deepEqual(splitProgressNote('All done.'), { text: 'All done.', unfinished: false });
});

test('the time limit answers even when the work never returns', async () => {
  assert.equal(await raceTimeLimit(new Promise<string>(() => {}), 10, () => 'stopped'), 'stopped');
  assert.equal(await raceTimeLimit(Promise.resolve('done'), 1000, () => 'stopped'), 'done');
});
