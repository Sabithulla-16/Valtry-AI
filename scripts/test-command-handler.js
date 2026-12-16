import assert from 'node:assert/strict';
import { isCommand, handleSelfChatCommand } from '../src/services/command-handler.js';
import { initializeRuntimeConfig } from '../src/services/runtime-config-service.js';
import { getFirewallSettings } from '../src/services/firewall-service.js';

console.log('Testing WhatsApp Self-Chat Command Handler...');

initializeRuntimeConfig();

// 1. isCommand recognition
assert.equal(isCommand('!settings'), true);
assert.equal(isCommand('/settings'), true);
assert.equal(isCommand('settings'), true);
assert.equal(isCommand('!status'), true);
assert.equal(isCommand('/status'), true);
assert.equal(isCommand('status'), true);
assert.equal(isCommand('!help'), true);
assert.equal(isCommand('!model'), true);
assert.equal(isCommand('!model openai/gpt-oss-120b'), true);
assert.equal(isCommand('!dryrun on'), true);
assert.equal(isCommand('!ping'), true);
assert.equal(isCommand('!prompt'), true);
assert.equal(isCommand('Hello, how are you?'), false);
assert.equal(isCommand(''), false);
assert.equal(isCommand(null), false);

// 2. Mock send outgoing for test execution
// handleSelfChatCommand internally calls sendOutgoingMessage, which throws if activeSocket is null in unit test.
// We test parsing and output generation by verifying commands.
try {
  await handleSelfChatCommand('12345@s.whatsapp.net', '!settings');
} catch (err) {
  // Expected to fail at delivery stage since no active socket is mocked, but must not fail in command formatting
  assert.match(err.message, /WhatsApp client is not connected|active socket not present/i);
}

try {
  await handleSelfChatCommand('12345@s.whatsapp.net', '!dryrun on');
  const fw = getFirewallSettings();
  assert.equal(fw.dryRun, true, 'dryrun on must update firewall settings');
} catch (err) {
  assert.match(err.message, /WhatsApp client is not connected|active socket not present/i);
  const fw = getFirewallSettings();
  assert.equal(fw.dryRun, true, 'dryrun on must update firewall settings');
}

try {
  await handleSelfChatCommand('12345@s.whatsapp.net', '!dryrun off');
  const fw = getFirewallSettings();
  assert.equal(fw.dryRun, false, 'dryrun off must update firewall settings');
} catch (err) {
  assert.match(err.message, /WhatsApp client is not connected|active socket not present/i);
  const fw = getFirewallSettings();
  assert.equal(fw.dryRun, false, 'dryrun off must update firewall settings');
}

console.log('PASS: WhatsApp command handler tests completed successfully.');
