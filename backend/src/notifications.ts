import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth } from './auth.js';
import { Notification } from './models.js';

const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next: NextFunction) => {
    fn(req, res).catch(next);
  };

const STATUSES = ['ativa', 'arquivada', 'excluida'] as const;

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get(
  '/',
  wrap(async (req, res) => {
    const status = STATUSES.includes(req.query.status as (typeof STATUSES)[number]) ? (req.query.status as (typeof STATUSES)[number]) : 'ativa';
    const items = await Notification.find({ user: req.currentUser!._id, status }).sort({ createdAt: -1 }).limit(200);
    res.json(items);
  }),
);

notificationsRouter.get(
  '/unread-count',
  wrap(async (req, res) => {
    const count = await Notification.countDocuments({ user: req.currentUser!._id, status: 'ativa', read: false });
    res.json({ count });
  }),
);

notificationsRouter.post(
  '/read-all',
  wrap(async (req, res) => {
    await Notification.updateMany({ user: req.currentUser!._id, status: 'ativa', read: false }, { read: true });
    res.json({ ok: true });
  }),
);

const patchSchema = z.object({
  read: z.boolean().optional(),
  status: z.enum(STATUSES).optional(),
});

notificationsRouter.patch(
  '/:id',
  wrap(async (req, res) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Notificação não encontrada' });
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Dados inválidos' });
    const notification = await Notification.findOne({ _id: id, user: req.currentUser!._id });
    if (!notification) return res.status(404).json({ message: 'Notificação não encontrada' });
    if (parsed.data.read !== undefined) notification.read = parsed.data.read;
    if (parsed.data.status !== undefined) notification.status = parsed.data.status;
    await notification.save();
    res.json(notification);
  }),
);
