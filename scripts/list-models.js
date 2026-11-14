import 'dotenv/config';
import { config } from '../src/config.js';

if (!config.groqApiKey || config.groqApiKey.startsWith('replace_')) {
  console.error('Set GROQ_API_KEY in your local .env file first.');
  process.exit(1);
}

try {
  const response = await fetch(config.groqModelsUrl, {
    headers: { Authorization: `Bearer ${config.groqApiKey}` }
  });

  const body = await response.text();
  if (!response.ok) {
    let message = body.slice(0, 400);
    try {
      message = JSON.parse(body)?.error?.message || message;
    } catch {
      // Keep raw provider response.
    }
    throw new Error(`HTTP ${response.status}: ${message}`);
  }

  const data = JSON.parse(body);
  const models = Array.isArray(data.data) ? data.data : [];

  console.log('Models currently exposed by your Groq API key:');
  for (const model of models) {
    if (model.id) console.log(`- ${model.id}`);
  }

  if (!models.length) {
    console.log('No models were returned. Check your Groq project permissions.');
  }
} catch (error) {
  console.error('Could not list Groq models:', error.message);
  process.exitCode = 1;
}
