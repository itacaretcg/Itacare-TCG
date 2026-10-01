import type { Types } from 'mongoose';
import { Notification } from './models.js';

/**
 * Cria uma notificação in-app para um usuário. Igual a `mails.*`: nunca lança — uma falha aqui
 * não pode derrubar a requisição que a disparou (ex.: finalizar um pedido).
 */
export async function notify(userId: string | Types.ObjectId, data: { icon?: string; title: string; body?: string; link?: string }) {
  try {
    await Notification.create({
      user: userId,
      icon: data.icon ?? '🔔',
      title: data.title,
      body: data.body ?? '',
      link: data.link ?? '',
    });
  } catch (err) {
    console.error('[notify] Falha ao criar notificação:', err);
  }
}
