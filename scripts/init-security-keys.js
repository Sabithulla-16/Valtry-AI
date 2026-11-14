import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const envPath = path.resolve(process.cwd(), '.env');
let contents = '';
try {
  contents = await readFile(envPath, 'utf8');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

// Repair literal newline markers from an interrupted/older initializer run.
contents = contents.replace(/\\\\n(?=MEMORY_(?:ENCRYPTION|ID_HMAC)_KEY=)/g, String.fromCharCode(10));
const lines = contents.split(/\\r?\\n/);
let generated = 0;

for (const name of ['MEMORY_ENCRYPTION_KEY', 'MEMORY_ID_HMAC_KEY']) {
  const index = lines.findIndex((line) => new RegExp('^[ \\t]*' + name + '[ \\t]*=').test(line));
  if (index >= 0 && lines[index].split('=').slice(1).join('=').trim()) continue;

  const line = name + '=' + randomBytes(32).toString('base64');
  if (index >= 0) lines[index] = line;
  else lines.push(line);
  generated += 1;
}

await writeFile(envPath, lines.join(String.fromCharCode(13, 10)).replace(/[\\r\\n]+$/, '') + String.fromCharCode(13, 10), {
  encoding: 'utf8',
  mode: 0o600
});

console.log(generated
  ? 'Generated missing 256-bit storage keys in .env. Secret values were not printed.'
  : 'Storage keys already exist. No changes made.');
