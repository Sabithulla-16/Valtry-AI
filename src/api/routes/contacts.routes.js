import { Router } from 'express';
import {
  getContacts,
  getContactById,
  approveContact,
  rejectContact,
  revokeContact,
  manualAddContact,
  deleteContact,
  getContactStatistics
} from '../../services/contact-service.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireFields } from '../middleware/validate-request.js';

export const contactsRouter = Router();

contactsRouter.use(authenticate);

contactsRouter.get('/', (req, res, next) => {
  try {
    const limit = Number.parseInt(req.query.limit || '50', 10);
    const offset = Number.parseInt(req.query.offset || '0', 10);
    const status = req.query.status || null;
    const search = req.query.search || '';

    const result = getContacts({ limit, offset, status, search });
    res.json({
      success: true,
      data: result,
      message: 'Contacts retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

contactsRouter.get('/pending', (req, res, next) => {
  try {
    const limit = Number.parseInt(req.query.limit || '50', 10);
    const offset = Number.parseInt(req.query.offset || '0', 10);

    const result = getContacts({ limit, offset, status: 'PENDING' });
    res.json({
      success: true,
      data: result,
      message: 'Pending contacts retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

contactsRouter.get('/statistics', (_req, res, next) => {
  try {
    const stats = getContactStatistics();
    res.json({
      success: true,
      data: stats,
      message: 'Contact statistics retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

contactsRouter.get('/:contactId', (req, res, next) => {
  try {
    const contact = getContactById(req.params.contactId);
    if (!contact) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Contact not found'
        }
      });
    }
    res.json({
      success: true,
      data: contact,
      message: 'Contact details retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

contactsRouter.post('/:contactId/approve', (req, res, next) => {
  try {
    const updated = approveContact(req.params.contactId, {
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: updated,
      message: 'Contact approved successfully'
    });
  } catch (error) {
    next(error);
  }
});

contactsRouter.post('/:contactId/reject', (req, res, next) => {
  try {
    const updated = rejectContact(req.params.contactId, {
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: updated,
      message: 'Contact rejected successfully'
    });
  } catch (error) {
    next(error);
  }
});

contactsRouter.post('/:contactId/revoke', (req, res, next) => {
  try {
    const updated = revokeContact(req.params.contactId, {
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: updated,
      message: 'Contact revoked successfully'
    });
  } catch (error) {
    next(error);
  }
});

contactsRouter.post('/manual-add', requireFields(['identifier']), (req, res, next) => {
  try {
    const contact = manualAddContact({
      identifier: req.body.identifier,
      pushName: req.body.pushName
    }, {
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.status(201).json({
      success: true,
      data: contact,
      message: 'Contact manually added and approved'
    });
  } catch (error) {
    next(error);
  }
});

contactsRouter.delete('/:contactId', (req, res, next) => {
  try {
    const result = deleteContact(req.params.contactId, {
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: result,
      message: 'Contact deleted successfully'
    });
  } catch (error) {
    next(error);
  }
});
