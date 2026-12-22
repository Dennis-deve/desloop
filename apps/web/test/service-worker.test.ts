import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('service worker activation removes only old shell caches, retaining offline lessons', async () => {
  const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  const handlers: Record<string, (event: { waitUntil: (work: Promise<unknown>) => void }) => void> = {};
  const removed: string[] = [];
  let claimed = false;
  const existing = ['desloop-shell-v6', 'desloop-pages-v6', 'desloop-shell-v7', 'desloop-pages-v7', 'desloop-content-v1', 'desloop-nudge', 'another-app-cache'];
  const worker = {
    addEventListener(name: string, handler: typeof handlers[string]) { handlers[name] = handler; },
    clients: { async claim() { claimed = true; } },
  };
  const caches = {
    async keys() { return existing; },
    async delete(name: string) { removed.push(name); return true; },
  };
  runInNewContext(source, { self: worker, caches });
  let work: Promise<unknown> | undefined;
  handlers.activate({ waitUntil(p) { work = p; } });
  assert.ok(work);
  await work;
  assert.deepEqual(removed.sort(), ['desloop-pages-v6', 'desloop-shell-v6']);
  assert.equal(claimed, true);
});
