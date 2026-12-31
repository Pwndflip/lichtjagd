import { load, analyze } from './core.js';
self.onmessage = async ({ data: { id, op, arg } }) => {
  try {
    const res = op === 'load' ? await load(arg) : analyze(arg);
    arg.img?.close?.();
    self.postMessage({ id, res });
  } catch (e) { self.postMessage({ id, err: String(e?.message || e) }); }
};
