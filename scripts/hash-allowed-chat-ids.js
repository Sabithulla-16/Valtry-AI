import 'dotenv/config';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../src/config.js';
import { getHashedChatId } from '../src/message-filter.js';

const envPath = path.resolve(process.cwd(), '.env');
if (config.allowedChatIdsAreHashed) {
  console.log('WhatsApp allowlist is already configured to use pseudonymous IDs. No changes made.');
  process.exit(0);
}

const hashes = [...config.allowedChatIds].map(getHashedChatId).filter(Boolean);
const unique = [...new Set(hashes)];
let content = await readFile(envPath, 'utf8');

const allowlistPattern = /^[ \t]*ALLOWED_CHAT_IDS[ \t]*=.*$/m;
if (allowlistPattern.test(content)) {
  content = content.replace(allowlistPattern, `ALLOWED_CHAT_IDS=${unique.join(',')}`);
} else {
  content += `\\nALLOWED_CHAT_IDS=${unique.join(',')}\\n`;
}

const hashedFlagPattern = /^[ \t]*ALLOWED_CHAT_IDS_HASHED[ \t]*=.*$/m;
if (hashedFlagPattern.test(content)) {
  content = content.replace(hashedFlagPattern, 'ALLOWED_CHAT_IDS_HASHED=true');
} else {
  content += '\\nALLOWED_CHAT_IDS_HASHED=true\\n';
}

await writeFile(envPath, content, { encoding: 'utf8', mode: 0o600 });
console.log(`Converted ${unique.length} allowlist entr(y/ies) to keyed pseudonymous IDs. Raw WhatsApp IDs were not printed.`);
