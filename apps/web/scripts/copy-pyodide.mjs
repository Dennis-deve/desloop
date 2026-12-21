// Copies the Python runtime into public/pyodide so it is served from our own origin and works offline.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const src = dirname(require.resolve('pyodide/package.json'));
const dest = join(import.meta.dirname, '..', 'public', 'pyodide');
mkdirSync(dest, { recursive: true });
for (const f of ['pyodide.js', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) {
  if (!existsSync(join(src, f))) throw new Error(`Missing ${f} in the pyodide package`);
  cpSync(join(src, f), join(dest, f));
}
console.log('Python runtime copied to public/pyodide');
