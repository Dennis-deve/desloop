/* Runs learner Python in a background thread so a stuck program can be stopped by ending the worker. */
importScripts('/pyodide/pyodide.js');

let ready = null;
function init() {
  ready ??= loadPyodide({ indexURL: '/pyodide/' });
  return ready;
}

self.onmessage = async (event) => {
  const { id, code } = event.data;
  try {
    const py = await init();
    let out = '';
    py.setStdout({ batched: (s) => { out += s + '\n'; } });
    py.setStderr({ batched: (s) => { out += s + '\n'; } });
    try {
      await py.runPythonAsync(code);
      self.postMessage({ id, ok: true, output: out });
    } catch (err) {
      // Show only the last lines of the traceback: the useful part for a learner.
      const lines = String(err && err.message ? err.message : err).trim().split('\n');
      self.postMessage({ id, ok: false, output: out, error: lines.slice(-4).join('\n') });
    }
  } catch (err) {
    self.postMessage({ id, ok: false, output: '', error: 'Python could not start: ' + err });
  }
};
self.postMessage({ id: 'boot' });
