import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluateTake } from '../src/feedback/engine.js';
import { compareVector } from '../src/feedback/live-compare.js';

const vectors = JSON.parse(readFileSync(new URL('./fixtures/tajweedformer-v4-vectors.json', import.meta.url)));
const byId = new Map(vectors.cases.map(entry => [entry.id, entry]));

test('refuses a take too short to align to the selected ayah', () => {
  const input = vectors.cases[0].input;
  const head = classes => ({ frames: 2, classes, values: new Float32Array(2 * classes).fill(-1) });
  assert.throws(() => evaluateTake({
    heads: { log_probs: head(38), inter1_log_probs: head(38), timing_log_probs: head(38),
      attr_qalqalah: head(3), gem: head(2) },
    calibration: JSON.parse(vectors.calibration), context: 'c16_l64', reference: input,
  }), /align/i);
});

function loadHeads(value) {
  return Object.fromEntries(Object.entries(value).map(([name, head]) => {
    const bytes = Buffer.from(head.float32le_base64, 'base64');
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const values = Float32Array.from({ length: bytes.byteLength / 4 }, (_, index) => data.getFloat32(index * 4, true));
    return [name, { frames: head.frames, classes: head.classes, values }];
  }));
}

for (const entry of vectors.cases.filter(item => item.heads || item.heads_from)) {
  test(`published feedback vector ${entry.id}`, () => {
    const calibration = JSON.parse(vectors.calibration);
    for (const [path, value] of Object.entries(entry.calibration_changes ?? {})) {
      const parts = path.split('.');
      const property = parts.pop();
      const parent = parts.reduce((object, part) => object[part], calibration);
      parent[property] = value;
    }
    const source = entry.heads ? entry : byId.get(entry.heads_from);
    const actual = evaluateTake({
      heads: loadHeads(source.heads), calibration, context: entry.context,
      reference: entry.input, optIn: entry.opt_in,
    });
    for (const field of ['path', 'path_word', 'sites', 'words', 'spans', 'madd', 'qalqalah', 'gemination', 'must_flag']) {
      const mismatch = compareVector(actual[field], entry[field], vectors.tolerance, field);
      assert.equal(mismatch, null, `${entry.id}: ${mismatch}`);
    }
  });
}
