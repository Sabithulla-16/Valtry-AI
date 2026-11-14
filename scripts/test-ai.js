import 'dotenv/config';
import { config } from '../src/config.js';
import { generateReply } from '../src/ai-client.js';

const prompt = process.argv.slice(2).join(' ') || 'Hello! Introduce yourself briefly.';

try {
  console.log(`Sending text test through router. Primary model: ${config.textPrimaryModel}`);
  const result = await generateReply({ text: prompt });
  console.log(`\n--- MODEL: ${result.modelUsed} | ROUTE: ${result.route} ---\n`);
  console.log(result.reply);
  console.log('\n--- TEST PASSED ---');
} catch (error) {
  console.error('\n--- MODEL ROUTER TEST FAILED ---');
  console.error(error.message);
  process.exitCode = 1;
}