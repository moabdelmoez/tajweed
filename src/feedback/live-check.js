import vectors from '../../tests/fixtures/tajweedformer-v4-vectors.json';
import { evaluateTake } from './engine.js';
import { compareVector } from './live-compare.js';

const HEADS = ['log_probs', 'inter1_log_probs', 'timing_log_probs', 'attr_qalqalah', 'gem'];
const FIELDS = ['path', 'path_word', 'sites', 'words', 'spans', 'madd', 'qalqalah', 'gemination', 'must_flag'];

function referenceFor(entry, original) {
  if (entry.kind === 'probe') return structuredClone(entry.input);
  const reference = {
    units: Array.from(original.units), words: Array.from(original.words),
    lengthening: structuredClone(entry.input.lengthening), geminate: structuredClone(entry.input.geminate),
  };
  if (entry.mutation) {
    let pathIndex = -1;
    const index = reference.units.findIndex(unit => {
      if (unit !== 1) pathIndex += 1;
      return unit !== 1 && pathIndex === entry.mutation.unit;
    });
    if (index < 0 || reference.units[index] !== entry.mutation.from) throw new Error(`Unexpected reference for ${entry.id}`);
    reference.units[index] = entry.mutation.to;
  }
  return reference;
}

export async function runLiveCheck({ model, onProgress = () => {} }) {
  if (!model.calibration || model.calibration.sha256 !== vectors.model.calibration_sha256) {
    return { status: 'no-vectors', calibration: model.calibration?.sha256 ?? 'unavailable' };
  }
  if (!model.reference || !model.sampleClips.length) throw new Error('The model did not provide a reference and sample clips.');
  await model.reference.fetch();
  let cases = 0;
  let sessions = 0;
  for (const context of vectors.model.contexts) {
    for (const clip of model.sampleClips) {
      const entries = vectors.cases.filter(entry => entry.context === context && entry.clip === clip.name);
      if (!entries.length) throw new Error(`No vector for ${clip.name} in ${context}.`);
      onProgress(`${clip.name} · ${context}`);
      const session = await model.listen({ from: clip, context, heads: HEADS, backend: 'cpu', pace: 'fast' });
      for await (const chunk of session.chunks) { void chunk; }
      const heads = await session.finish();
      sessions += 1;
      for (const entry of entries) {
        const calibration = structuredClone(model.calibration.json);
        for (const [path, value] of Object.entries(entry.calibration_changes ?? {})) {
          const parts = path.split('.');
          const property = parts.pop();
          parts.reduce((object, part) => object[part], calibration)[property] = value;
        }
        const [surah, ayah] = entry.ayah;
        const reference = referenceFor(entry, await model.reference.units(surah, ayah));
        const actual = evaluateTake({ heads, calibration, context, reference, optIn: entry.opt_in });
        for (const field of FIELDS) {
          const mismatch = compareVector(actual[field], entry[field], vectors.tolerance, field);
          if (mismatch) throw new Error(`${entry.id}: ${mismatch}`);
        }
        cases += 1;
      }
    }
  }
  return { status: 'passed', contexts: vectors.model.contexts.length, sessions, cases };
}
