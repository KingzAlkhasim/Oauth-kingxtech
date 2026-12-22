// What K-XpertAI remembers about a job it did not finish, so that "Continue"
// carries on instead of starting again. Kept free of server imports so it can be tested.
import type { ToolStep } from './agentTools';

/** The host cuts the request at 300 seconds. Stop early enough to still save and reply. */
export const RUN_HARD_LIMIT_MS = 265_000;

export const UNFINISHED_SENTENCE = 'I stopped before finishing, to stay inside the limit for one message. Press Continue and I will carry on from here.';
const USAGE_STOP = 'Stopped to protect your usage.';
const PROGRESS_MARK = '\n\n[KX-PROGRESS]\n';

export function isUnfinishedReply(text: string): boolean {
  return text.includes(UNFINISHED_SENTENCE) || text.includes(USAGE_STOP);
}

/** The saved reply: what the person saw, plus a note only the model needs. */
export function withProgressNote(reply: string, steps: ToolStep[]): string {
  const paths = (tool: string) => [...new Set(steps
    .filter((s) => s.tool === tool && s.status === 'ok' && typeof s.args?.path === 'string')
    .map((s) => String(s.args.path).slice(0, 200)))].slice(0, 60);
  const lines = [
    ['Files already written', paths('writeProjectFile')],
    ['Folders already created', paths('createProjectFolder')],
    ['Files already deleted', paths('deleteProjectFile')],
  ].filter(([, list]) => list.length > 0).map(([label, list]) => `${label}: ${(list as string[]).join(', ')}`);
  lines.push('This job is not finished. If asked to continue, do not start again: keep the work already done, check the files, and do only what is still missing from the earlier request. Write one file at a time.');
  return reply + PROGRESS_MARK + lines.join('\n');
}

export function splitProgressNote(saved: string): { text: string; unfinished: boolean } {
  const at = saved.indexOf(PROGRESS_MARK);
  return at === -1 ? { text: saved, unfinished: false } : { text: saved.slice(0, at), unfinished: true };
}

/** Resolves with the work, or with `onLimit()` if the work is still running after `ms`. */
export async function raceTimeLimit<T>(work: Promise<T>, ms: number, onLimit: () => T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([work, new Promise<T>((resolve) => { timer = setTimeout(() => resolve(onLimit()), Math.max(0, ms)); })]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
