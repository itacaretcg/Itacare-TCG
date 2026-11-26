/**
 * Hub de Eventos em Tempo Real (Server-Sent Events - SSE)
 * Itacaré TCG
 */

import type { Response } from 'express';

class AuctionEventsHub {
  private clients: Map<string, Set<Response>> = new Map();

  /**
   * Registra uma conexão SSE de um cliente em um leilão específico
   */
  addClient(auctionId: string, res: Response): void {
    if (!this.clients.has(auctionId)) {
      this.clients.set(auctionId, new Set());
    }
    this.clients.get(auctionId)!.add(res);

    // Heartbeat a cada 25 segundos para manter a conexão aberta em proxies e no Render
    const heartbeatTimer = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeatTimer);
      }
    }, 25000);

    res.on('close', () => {
      clearInterval(heartbeatTimer);
      this.removeClient(auctionId, res);
    });
  }

  /**
   * Remove a conexão quando o cliente desconecta
   */
  removeClient(auctionId: string, res: Response): void {
    const set = this.clients.get(auctionId);
    if (set) {
      set.delete(res);
      if (set.size === 0) {
        this.clients.delete(auctionId);
      }
    }
  }

  /**
   * Emite uma mensagem em tempo real para todos os clientes conectados ao leilão
   */
  emitAuctionUpdate(auctionId: string, data: Record<string, unknown>): void {
    const set = this.clients.get(auctionId);
    if (!set || set.size === 0) return;

    const payload = `data: ${JSON.stringify(data)}\n\n`;
    for (const client of set) {
      try {
        client.write(payload);
      } catch {
        // Conexão perdida; o handler de close cuidará da remoção
      }
    }
  }
}

export const auctionEvents = new AuctionEventsHub();
