export function compareVector(actual, expected, tolerance, path = '') {
  if (path.endsWith('.label')) return null;
  if (typeof expected === 'number' && typeof actual === 'number') {
    const limit = /(?:fused|llr_)/.test(path) ? tolerance.llr
      : /(?:p_burst|p_held)/.test(path) ? tolerance.probability
        : /ratio|median/.test(path) ? tolerance.ratio : 0;
    return Number.isFinite(actual) && Math.abs(actual - expected) <= limit ? null : `${path}: expected ${expected}, got ${actual}`;
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return `${path}: array differs`;
    for (let i = 0; i < expected.length; i += 1) {
      const mismatch = compareVector(actual[i], expected[i], tolerance, `${path}[${i}]`);
      if (mismatch) return mismatch;
    }
    return null;
  }
  if (expected && typeof expected === 'object') {
    if (!actual || typeof actual !== 'object') return `${path}: object missing`;
    for (const [key, value] of Object.entries(expected)) {
      const mismatch = compareVector(actual[key], value, tolerance, path ? `${path}.${key}` : key);
      if (mismatch) return mismatch;
    }
    return null;
  }
  return actual === expected ? null : `${path}: expected ${expected}, got ${actual}`;
}
