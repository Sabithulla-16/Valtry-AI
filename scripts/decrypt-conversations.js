import 'dotenv/config';
import { readFile, writeFile } from 'node:fs/promises';
import { decryptJson } from '../src/security/crypto-store.js';

const encryptedFile = './data/conversations.enc';
const outputFile = './data/conversations-decrypted.json';

try {
    const encrypted = JSON.parse(
        await readFile(encryptedFile, 'utf8')
    );

    const conversations = decryptJson(encrypted);

    await writeFile(
        outputFile,
        JSON.stringify(conversations, null, 2),
        { encoding: 'utf8', mode: 0o600 }
    );

    console.log('Successfully decrypted conversations!');
    console.log('Output:', outputFile);
} catch (error) {
    console.error('Decryption failed:', error.message);
}