import { evaluateTake } from './engine.js';

self.onmessage = event => {
  try { self.postMessage({ result: evaluateTake(event.data) }); }
  catch (error) { self.postMessage({ error: error.message }); }
};
