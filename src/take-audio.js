const TEMP_DIRECTORY = 'recitation-review-audio';
const MAX_TEMP_AGE_MS = 24 * 60 * 60 * 1000;

async function openSpillDirectory() {
  const root = await navigator.storage.getDirectory();
  const parent = await root.getDirectoryHandle(TEMP_DIRECTORY, { create: true });
  const name = `${Date.now()}-${crypto.randomUUID()}`;
  const directory = await parent.getDirectoryHandle(name, { create: true });
  return {
    async write(index, page) {
      const file = await directory.getFileHandle(String(index), { create: true });
      const writer = await file.createWritable();
      try {
        await writer.write(page);
        await writer.close();
      } catch (error) {
        await writer.abort().catch(() => {});
        throw error;
      }
      return file;
    },
    remove: () => parent.removeEntry(name, { recursive: true }),
  };
}

export async function pruneStalePracticeAudio() {
  try {
    const root = await navigator.storage.getDirectory();
    const parent = await root.getDirectoryHandle(TEMP_DIRECTORY);
    const before = Date.now() - MAX_TEMP_AGE_MS;
    for await (const name of parent.keys()) {
      const time = /^(\d+)-/u.exec(name);
      if (time && Number(time[1]) < before) await parent.removeEntry(name, { recursive: true });
    }
  } catch {
    // Private browsing can disable temporary file storage.
  }
}

export function createTakeAudio({
  pageSamples = 262144, memoryPages = 16, openSpill = openSpillDirectory,
} = {}) {
  const pages = [];
  let page = new Float32Array(pageSamples);
  let used = 0;
  let spill;

  async function append(samples) {
    let offset = 0;
    while (page && offset < samples.length) {
      const size = Math.min(pageSamples - used, samples.length - offset);
      page.set(samples.subarray(offset, offset + size), used);
      offset += size;
      used += size;
      if (used !== pageSamples) continue;
      try {
        if (pages.length < memoryPages) pages.push(page);
        else {
          spill ??= await openSpill();
          pages.push(await spill.write(pages.length, page));
        }
        page = new Float32Array(pageSamples);
      } catch {
        page = null;
      }
      used = 0;
    }
  }

  async function read(start, end) {
    if (start < 0 || end <= start || end > pages.length * pageSamples + used) return null;
    const output = new Float32Array(end - start);
    let position = start;
    while (position < end) {
      const index = Math.floor(position / pageSamples);
      const offset = position % pageSamples;
      const length = Math.min(pageSamples - offset, end - position);
      const entry = pages[index] ?? page;
      const samples = entry instanceof Float32Array
        ? entry.subarray(offset, offset + length)
        : new Float32Array(await (await entry.getFile()).slice(offset * 4, (offset + length) * 4).arrayBuffer());
      output.set(samples, position - start);
      position += length;
    }
    return output;
  }

  async function dispose() {
    pages.length = 0;
    page = null;
    used = 0;
    await spill?.remove().catch(() => {});
  }

  return { append, read, dispose };
}
