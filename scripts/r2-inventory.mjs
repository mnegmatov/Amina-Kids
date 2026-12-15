import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

const directory = process.argv[2];
if (!directory) throw new Error('Pass the local backup directory containing object files.');

async function inventory(root) {
  let objects = 0;
  let bytes = 0;
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) {
      const nested = await inventory(path);
      objects += nested.objects;
      bytes += nested.bytes;
    } else if (entry.isFile()) {
      objects += 1;
      bytes += (await stat(path)).size;
    } else {
      throw new Error('Backup contains a symlink or another unsupported entry.');
    }
  }
  return { objects, bytes };
}

console.log(JSON.stringify(await inventory(directory)));
