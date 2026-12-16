import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { isSupabaseEnabled } from '../../supabase.js';
import {
  getContactsFromSupabase,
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

dataRouter.get('/contacts', async (_req, res, next) => {
  try {
    const contacts = await getContactsFromSupabase();
    res.json({ success: true, data: contacts });
  } catch (err) {
    next(err);
  }
});

dataRouter.get('/pending', async (_req, res, next) => {
  try {
    const pending = await getPendingFromSupabase();
    res.json({ success: true, data: pending });
  } catch (err) {
    next(err);
  }
});

dataRouter.delete('/pending/:chatHash', async (req, res, next) => {
  try {
    await deletePendingForChatFromSupabase(req.params.chatHash);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

dataRouter.get('/messages', async (req, res, next) => {
  try {
    const { chatHash = null, limit = 100 } = req.query;
    const messages = await getMessagesFromSupabase({ chatHash, limit });
    res.json({ success: true, data: messages });
  } catch (err) {
    next(err);
  }
});

dataRouter.delete('/messages', async (req, res, next) => {
  try {
    const { chatHash = null } = req.query;
    await deleteMessagesFromSupabase(chatHash);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});
