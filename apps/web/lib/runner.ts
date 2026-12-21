export type Language = 'html' | 'javascript' | 'python';

export const FILE_FOR: Record<Language, string> = { html: 'index.html', javascript: 'main.js', python: 'main.py' };
export const STARTER: Record<Language, string> = {
  html: '<h1>My page</h1>\n<p>Edit me and press Run.</p>\n',
  javascript: 'console.log("Hello from JavaScript");\n',
  python: 'print("Hello from Python")\n',
};

export function languageOf(files: Record<string, string>): Language {
  if ('main.py' in files) return 'python';
  if ('main.js' in files) return 'javascript';
  return 'html';
}

export interface RunResult { ok: boolean; output: string; error?: string }
export const RUN_TIMEOUT_MS = 8000;

let worker: Worker | null = null;
let seq = 0;

function getWorker(): Worker {
  worker ??= new Worker('/py-worker.js');
  return worker;
}

/** Runs Python in a worker. If it takes too long (for example an endless loop), the worker is ended and replaced. */
export function runPython(code: string, timeoutMs = RUN_TIMEOUT_MS, firstRunExtraMs = 30000): Promise<RunResult> {
  const w = getWorker();
  const id = String(++seq);
  const limit = firstRunExtraMs + timeoutMs; // the first run also loads the Python engine
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      w.terminate();
      worker = null;
      resolve({ ok: false, output: '', error: 'Your program ran for too long and was stopped. Check for a loop that never ends.' });
    }, limit);
    w.onmessage = (e: MessageEvent) => {
      if (e.data.id !== id) return;
      clearTimeout(timer);
      resolve({ ok: e.data.ok, output: e.data.output ?? '', error: e.data.error });
    };
    w.postMessage({ id, code });
  });
}

/** Page for a sandboxed iframe. Scripts may run, but the frame has no access to the app, cookies or storage. */
export function jsFrameDoc(code: string): string {
  const safe = code.replace(/<\/script/gi, '<\\/script');
  return `<!doctype html><body><script>
const send=(t)=>parent.postMessage({desloop:true,t:String(t)},'*');
console.log=(...a)=>send(a.join(' '));console.error=(...a)=>send('Error: '+a.join(' '));
addEventListener('error',e=>send('Error: '+e.message));
</script><script>${safe}</script></body>`;
}

const PY_FILES = ['/py-worker.js', '/pyodide/pyodide.js', '/pyodide/pyodide.asm.js', '/pyodide/pyodide.asm.wasm', '/pyodide/python_stdlib.zip', '/pyodide/pyodide-lock.json'];

/** Waits until the service worker is in charge of this page, so what we download is really saved. */
async function waitForServiceWorker(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller) return true;
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(false), 5000);
    navigator.serviceWorker.addEventListener('controllerchange', () => { clearTimeout(t); resolve(true); }, { once: true });
  });
}

/** Downloads the Python engine once so it is saved by the service worker for offline use. True only when every file is saved. */
export async function warmPythonRuntime(): Promise<boolean> {
  try {
    if (!(await waitForServiceWorker())) return false;
    for (const f of PY_FILES) {
      const res = await fetch(f);
      if (!res.ok) return false;
      await res.arrayBuffer(); // read it fully so the whole file is cached
    }
    // The service worker saves files as they stream past; confirm they are all there.
    for (const f of PY_FILES) {
      let saved = false;
      for (let i = 0; i < 40 && !saved; i++) {
        saved = !!(await caches.match(f));
        if (!saved) await new Promise((r) => setTimeout(r, 250));
      }
      if (!saved) return false;
    }
    return true;
  } catch {
    return false;
  }
}
