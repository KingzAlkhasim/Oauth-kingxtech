import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';

const store = new Map<string, string>();
(globalThis as any).window = {
  localStorage: {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
};

// @ts-ignore plain JS module from the frontend
const idea = await import('../../src/lib/pendingIdea.js');

beforeEach(() => store.clear());

test('cleans control characters, extra spaces and length', () => {
    assert.equal(idea.cleanIdea('  a\nwebsite\t for   me '), 'a website for me');
    assert.equal(idea.cleanIdea('x'.repeat(1000)).length, idea.IDEA_MAX);
    assert.equal(idea.cleanIdea(42 as any), '');
  });

test('remembers an idea and hands it over once', () => {
    assert.equal(idea.saveIdea('Website for my fabric shop'), true);
    assert.equal(idea.takeIdea(), 'Website for my fabric shop');
    assert.equal(idea.takeIdea(), '');
  });

test('forgets an idea older than two hours', () => {
    idea.saveIdea('old idea', Date.now() - 3 * 60 * 60 * 1000);
    assert.equal(idea.readIdea(), '');
  });

test('ignores an empty idea', () => {
    assert.equal(idea.saveIdea('   '), false);
    assert.equal(idea.readIdea(), '');
  });
