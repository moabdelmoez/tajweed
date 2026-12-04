import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [{
    name: 'tajweed-service-worker',
    apply: 'build',
    writeBundle({ dir }) {
      const worker = 'service-worker.js';
      const files = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile() && entry.name !== worker)
        .map(entry => join(entry.parentPath, entry.name).slice(dir.length + 1))
        .sort();
      const source = readFileSync(new URL('./src/service-worker.js', import.meta.url), 'utf8');
      const hash = createHash('sha256').update(source);
      for (const file of files) hash.update(file).update(readFileSync(join(dir, file)));
      const build = hash.digest('hex').slice(0, 16);
      writeFileSync(join(dir, worker), `const BUILD = ${JSON.stringify(build)};\nconst FILES = ${JSON.stringify(files)};\n${source}`);
    },
  }],
});
