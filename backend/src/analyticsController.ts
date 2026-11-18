import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { PageView, Visitor, User, Order } from './models.js';

const hitSchema = z.object({
  path: z.string().trim().min(1).max(120),
  vid: z.string().trim().min(8).max(64).optional(),
});

const DAY_MS = 24 * 3600_000;

export function bahiaDay(date = new Date()): string {
  return date.toLocaleDateString('en-CA', { timeZone: 'America/Bahia' });
}

/**
 * Deriva um identificador de visitante anônimo no servidor (padrão Plausible Analytics)
 * usando HMAC-SHA256(dia + salt, user-agent + ip), eliminando dependência estrita de localStorage/cookies.
 */
export function deriveVisitorId(req: Request, saltKey = process.env.SESSION_SALT || 'itacare-tcg-salt'): string {
  const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || req.socket.remoteAddress || '';
  const ua = (req.headers['user-agent'] as string) || '';
  const day = bahiaDay();
  return crypto.createHmac('sha256', `${day}:${saltKey}`).update(`${ua}:${ip}`).digest('hex').slice(0, 32);
}

function lastDays(end: Date, count: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    bahiaDay(new Date(end.getTime() - i * DAY_MS)),
  ).reverse();
}

function normalizePath(raw: string): string {
  const clean = raw
    .split('?')[0]!
    .split('#')[0]!
    .replace(/[0-9a-f]{24}/gi, ':id');
  return clean.length > 1 ? clean.replace(/\/+$/, '') : '/';
}

export async function recordHit(req: Request, res: Response): Promise<void> {
  const parsed = hitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Parâmetros inválidos' });
    return;
  }

  const path = normalizePath(parsed.data.path);
  // Área administrativa não entra na contagem de visitantes públicos do marketplace
  if (path.startsWith('/admin')) {
    res.status(204).end();
    return;
  }

  const day = bahiaDay();
  const vid = parsed.data.vid || deriveVisitorId(req);
  await Promise.all([
    PageView.updateOne({ day, path }, { $inc: { views: 1 } }, { upsert: true }),
    Visitor.updateOne(
      { day, vid },
      { $setOnInsert: { day, vid } },
      { upsert: true },
    ),
  ]);

  res.status(204).end();
}

const summaryQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(90).default(30),
});

export async function getAnalyticsSummary(req: Request, res: Response): Promise<void> {
  const parsed = summaryQuerySchema.safeParse(req.query);
  const rangeDays = parsed.success ? parsed.data.days : 30;

  const now = new Date();
  const days = lastDays(now, rangeDays);
  const start = new Date(now.getTime() - rangeDays * DAY_MS);

  const [
    viewsByDay,
    visitorsByDay,
    uniqueVisitors,
    topPages,
    totalUsers,
    newUsers,
    recentOrders,
  ] = await Promise.all([
    PageView.aggregate<{ _id: string; views: number }>([
      { $match: { day: { $in: days } } },
      { $group: { _id: '$day', views: { $sum: '$views' } } },
    ]),
    Visitor.aggregate<{ _id: string; count: number }>([
      { $match: { day: { $in: days } } },
      { $group: { _id: '$day', count: { $sum: 1 } } },
    ]),
    Visitor.distinct('vid', { day: { $in: days } }),
    PageView.aggregate<{ _id: string; views: number }>([
      { $match: { day: { $in: days } } },
      { $group: { _id: '$path', views: { $sum: '$views' } } },
      { $sort: { views: -1 } },
      { $limit: 8 },
    ]),
    User.countDocuments(),
    User.countDocuments({ createdAt: { $gte: start } }),
    Order.find({
      createdAt: { $gte: start },
      status: { $ne: 'cancelado' },
    }).lean(),
  ]);

  const viewsByDayMap = new Map(viewsByDay.map((v) => [v._id, v.views]));
  const visitorsByDayMap = new Map(visitorsByDay.map((v) => [v._id, v.count]));

  const series = days.map((day) => ({
    day,
    views: viewsByDayMap.get(day) ?? 0,
    visitors: visitorsByDayMap.get(day) ?? 0,
  }));

  const totalViews = series.reduce((sum, s) => sum + s.views, 0);

  // Métricas de receita e pedidos no período
  let totalRevenue = 0;
  const gameStats = new Map<string, { revenue: number; count: number }>();
  const activeBuyerIds = new Set<string>();

  for (const o of recentOrders) {
    totalRevenue += o.total;
    if (o.buyer) activeBuyerIds.add(String(o.buyer));

    for (const item of o.items) {
      const g = (item.game || 'pokemon').toLowerCase();
      const curr = gameStats.get(g) || { revenue: 0, count: 0 };
      curr.revenue += item.price;
      curr.count += 1;
      gameStats.set(g, curr);
    }
  }

  const byGame = Array.from(gameStats.entries())
    .map(([game, stat]) => ({ game, revenue: stat.revenue, count: stat.count }))
    .sort((a, b) => b.revenue - a.revenue);

  const ordersCount = recentOrders.length;
  const avgTicket = ordersCount > 0 ? totalRevenue / ordersCount : 0;

  res.json({
    range: { days: rangeDays, start: start.toISOString(), end: now.toISOString() },
    totals: { views: totalViews, uniqueVisitors: uniqueVisitors.length },
    series,
    topPages: topPages.map((p) => ({ path: p._id, views: p.views })),
    platform: {
      totalUsers,
      newUsers,
      activeUsers: activeBuyerIds.size,
      revenue: {
        total: totalRevenue,
        orders: ordersCount,
        avgTicket,
        byGame,
      },
    },
  });
}

const DEMO_PATHS = ['/', '/produtos', '/produtos?category=single', '/produtos?category=booster', '/vender', '/carrinho'];

/** Gera 14 dias de visitas fictícias para visualização dos gráficos */
export async function seedDemoAnalytics(_req: Request, res: Response): Promise<void> {
  const days = lastDays(new Date(), 14);
  const pageOps = days.flatMap((day) =>
    DEMO_PATHS.map((path) => ({
      updateOne: {
        filter: { day, path },
        update: {
          $set: {
            day,
            path,
            demo: true,
            views: Math.round(15 + Math.random() * 45 + (path === '/' ? 30 : 0)),
          },
        },
        upsert: true,
      },
    })),
  );

  const visitorOps = days.flatMap((day) => {
    const uniques = Math.round(8 + Math.random() * 20);
    return Array.from({ length: uniques }, (_, i) => ({
      updateOne: {
        filter: { day, vid: `demo-${day}-${i}` },
        update: { $setOnInsert: { day, vid: `demo-${day}-${i}`, demo: true } },
        upsert: true,
      },
    }));
  });

  await Promise.all([PageView.bulkWrite(pageOps), Visitor.bulkWrite(visitorOps)]);
  res.json({ ok: true });
}

export async function clearDemoAnalytics(_req: Request, res: Response): Promise<void> {
  await Promise.all([
    PageView.deleteMany({ demo: true }),
    Visitor.deleteMany({ demo: true }),
  ]);
  res.json({ ok: true });
}
