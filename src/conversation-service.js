import { generateReply } from './ai-client.js';
import { formatWhatsAppReply } from './response-formatter.js';

/**
 * Pure, stateless conversational reply generator.
 * No server-side persistence of conversation messages, history, or metadata.
 */
export async function replyInConversation({ conversationId, text, image }) {
  const id = String(conversationId || '').trim();
  if (!id) throw new Error('conversationId is required');

  // Router operates statelessly on the current turn input without server-side history
  const routed = await generateReply({ text, image, history: [] });
  const reply = formatWhatsAppReply(routed.reply);

  return {
    reply,
    conversationId: id,
    historyMessagesUsed: 0,
    modelUsed: routed.modelUsed,
    route: routed.route,
    fallbackUsed: routed.fallbackUsed,
    visionUnavailable: routed.visionUnavailable
  };
}

export async function resetConversation(conversationId) {
  const id = String(conversationId || '').trim();
  if (!id) throw new Error('conversationId is required');
  // Stateless; nothing stored on server
  return { conversationId: id, cleared: true };
}

export async function deleteConversation(conversationId) {
  const id = String(conversationId || '').trim();
  if (!id) throw new Error('conversationId is required');
  return { conversationId: id, deleted: true };
}

export async function listConversations() {
  return { total: 0, items: [] };
}

export async function getConversationDetails() {
  return null;
}
