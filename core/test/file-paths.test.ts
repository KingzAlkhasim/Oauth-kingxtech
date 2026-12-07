import assert from 'node:assert/strict';
import { test } from 'node:test';
import { folderPaths, canMoveInto, movedPath, joinPath } from '../../src/lib/filePaths.js';

test('folderPaths includes implicit parents and explicit folders', () => {
  const files = [{ path: 'index.html' }, { path: 'img/a.png' }, { path: 'src/ui/b.js' }, { path: 'empty', is_folder: true }];
  assert.deepEqual(folderPaths(files), ['empty', 'img', 'src', 'src/ui']);
});

test('movedPath and joinPath', () => {
  assert.equal(movedPath('logo.png', 'img'), 'img/logo.png');
  assert.equal(movedPath('img/logo.png', ''), 'logo.png');
  assert.equal(joinPath('', 'a.txt'), 'a.txt');
});

test('canMoveInto blocks no-ops and moving a folder into itself', () => {
  assert.equal(canMoveInto('img/a.png', false, 'img'), false);
  assert.equal(canMoveInto('img/a.png', false, ''), true);
  assert.equal(canMoveInto('a.png', false, ''), false);
  assert.equal(canMoveInto('src', true, 'src'), false);
  assert.equal(canMoveInto('src', true, 'src/ui'), false);
  assert.equal(canMoveInto('src', true, 'img'), true);
  assert.equal(canMoveInto('src', true, 'srcx'), true);
});
