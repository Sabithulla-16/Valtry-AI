import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { isSupabaseEnabled } from '../../supabase.js';
import {
  computeChatHash,
  approveContact,
  blockContact
} from '../../services/firewall-service.js';
import {
  getContactsFromSupabase,
  upsertContactInSupabase,
  deleteContactFromSupabase,
  getMessagesFromSupabase,
  deleteMessagesFromSupabase,
  getPendingFromSupabase,
  deletePendingForChatFromSupabase
} from '../../services/supabase-store.js';

export const dataRouter = Router();

dataRouter.use(authenticate);

dataRouter.get('/status', (_req, res) => {
  res.json({
    success: true,
    data: {
      supabaseEnabled: isSupabaseEnabled()
    }
  });
});

dataRouter.get('/contacts', async (req, res, next) => {
  try {
    const contacts = await getContactsFromSupabase(req.user.id);
    res.json({ success: true, data: contacts });
  } catch (err) {
    next(err);
  }
});

dataRouter.post('/contacts', async (req, res, next) => {
  try {
    const { jid, chatHash: rawHash, name = null, state = 'approved' } = req.body || {};
    const chatHash = rawHash || (jid ? computeChatHash(jid) : null);
    if (!chatHash) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_PAYLOAD', message: 'jid or chatHash is required' }
      });
    }

    if (state === 'approved') {
      approveContact(chatHash, jid, req.user.id);
      await deletePendingForChatFromSupabase({ chatHash, userId: req.user.id });
    } else if (state === 'blocked') {
      blockContact(chatHash, req.user.id);
      await deletePendingForChatFromSupabase({ chatHash, userId: req.user.id });
    } else {
      await upsertContactInSupabase({ chatHash, userId: req.user.id, jid, name, state });
    }

    res.json({ success: true, data: { chatHash, jid, name, state } });
  } catch (err) {
    next(err);
  }
});

dataRouter.delete('/contacts/:chatHash', async (req, res, next) => {
  try {
    await deleteContactFromSupabase({ chatHash: req.params.chatHash, userId: req.user.id });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

dataRouter.get('/pending', async (req, res, next) => {
  try {
    const pending = await getPendingFromSupabase(req.user.id);
    res.json({ success: true, data: pending });
  } catch (err) {
    next(err);
  }
});

dataRouter.delete('/pending/:chatHash', async (req, res, next) => {
  try {
    await deletePendingForChatFromSupabase({ chatHash: req.params.chatHash, userId: req.user.id });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

dataRouter.get('/messages', async (req, res, next) => {
  try {
    const { chatHash = null, limit = 100 } = req.query;
    const messages = await getMessagesFromSupabase({ userId: req.user.id, chatHash, limit });
    res.json({ success: true, data: messages });
  } catch (err) {
    next(err);
  }
});

dataRouter.delete('/messages', async (req, res, next) => {
  try {
    const { chatHash = null } = req.query;
    await deleteMessagesFromSupabase({ userId: req.user.id, chatHash });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});
