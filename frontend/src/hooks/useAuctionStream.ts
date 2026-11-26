/**
 * Hook de Sincronização em Tempo Real via SSE (Server-Sent Events)
 * Itacaré TCG
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { type PublicAuction, type PublicBid, fetchAuctionDetail } from '../services/auctionService.js';

const API_BASE = ((import.meta as unknown as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL ?? '').replace(/\/+$/, '') || '/api';

export interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isOver: boolean;
  rawMs: number;
}

export function calculateTimeLeft(targetDateStr?: string): TimeLeft {
  if (!targetDateStr) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isOver: true, rawMs: 0 };
  }

  const diff = new Date(targetDateStr).getTime() - Date.now();
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isOver: true, rawMs: 0 };
  }

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diff % (1000 * 60)) / 1000);

  return { days, hours, minutes, seconds, isOver: false, rawMs: diff };
}

export function useAuctionStream(auctionId?: string) {
  const [auction, setAuction] = useState<PublicAuction | null>(null);
  const [bids, setBids] = useState<PublicBid[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [timeLeft, setTimeLeft] = useState<TimeLeft>(() => calculateTimeLeft());
  const [isExtended, setIsExtended] = useState(false);
  const extendedTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const loadInitial = useCallback(async () => {
    if (!auctionId) return;
    try {
      const data = await fetchAuctionDetail(auctionId);
      setAuction(data.auction);
      setBids(data.bids);
      setTimeLeft(calculateTimeLeft(data.auction.endTime));
    } catch (err) {
      console.error('[useAuctionStream] Erro ao carregar dados iniciais:', err);
    }
  }, [auctionId]);

  // Loop de contagem regressiva suave a cada 1 segundo
  useEffect(() => {
    if (!auction?.endTime) return;

    const interval = setInterval(() => {
      setTimeLeft(calculateTimeLeft(auction.endTime));
    }, 1000);

    return () => clearInterval(interval);
  }, [auction?.endTime]);

  // Conexão SSE
  useEffect(() => {
    if (!auctionId) return;

    loadInitial();

    const streamUrl = `${API_BASE}/auctions/${auctionId}/stream`;
    const es = new EventSource(streamUrl, { withCredentials: true });

    es.onopen = () => {
      setIsConnected(true);
    };

    es.onmessage = (e) => {
      try {
        const payload = JSON.parse(e.data);

        if (payload.event === 'INIT') {
          if (payload.auction) setAuction(payload.auction);
          if (payload.bids) setBids(payload.bids);
        } else if (payload.event === 'AUCTION_UPDATE') {
          setAuction((prev) => {
            if (!prev) return null;
            return {
              ...prev,
              currentPrice: payload.currentPrice ?? prev.currentPrice,
              totalBids: payload.totalBids ?? prev.totalBids,
              endTime: payload.endTime ?? prev.endTime,
              currentWinnerMasked: payload.currentWinnerMasked ?? prev.currentWinnerMasked,
            };
          });

          if (payload.lastBid) {
            setBids((prev) => [payload.lastBid, ...prev.filter((b) => b.id !== payload.lastBid.id)]);
          }

          if (payload.extended) {
            setIsExtended(true);
            if (extendedTimeoutRef.current) clearTimeout(extendedTimeoutRef.current);
            extendedTimeoutRef.current = setTimeout(() => setIsExtended(false), 5000);
          }
        } else if (payload.event === 'AUCTION_ENDED') {
          setAuction((prev) => (prev ? { ...prev, status: 'ended' } : null));
        }
      } catch (err) {
        console.warn('[useAuctionStream] Falha no parse do evento SSE:', err);
      }
    };

    es.onerror = () => {
      setIsConnected(false);
    };

    return () => {
      es.close();
      if (extendedTimeoutRef.current) clearTimeout(extendedTimeoutRef.current);
    };
  }, [auctionId, loadInitial]);

  return {
    auction,
    bids,
    isConnected,
    timeLeft,
    isExtended,
    refreshDetail: loadInitial,
  };
}
