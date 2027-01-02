import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from './auth.js';
import { parseDeckTextList, parseMypDeckHtml, parseMypDeckUrl } from './deckParser.js';
import { fetchMypHtml } from './mypStoreImporter.js';

export const deckRouter = Router();

const IMPORT_WINDOW_MS = 10 * 60_000;
const IMPORT_MAX_PER_WINDOW = 15;
const importAttemptsByUser = new Map<string, number[]>();

function checkImportRateLimit(userId: string): boolean {
  const now = Date.now();
  const recent = (importAttemptsByUser.get(userId) ?? []).filter((ts) => now - ts < IMPORT_WINDOW_MS);
  if (recent.length >= IMPORT_MAX_PER_WINDOW) {
    importAttemptsByUser.set(userId, recent);
    return false;
  }
  recent.push(now);
  importAttemptsByUser.set(userId, recent);
  return true;
}

const parseTextBodySchema = z.object({
  text: z.string().trim().min(2, 'Cole a lista de cartas do deck.').max(15_000),
});

const importMypBodySchema = z.object({
  url: z.string().trim().min(10, 'Informe o link do deck no MYP Cards.').max(400),
});

// POST /api/decks/parse-text
// Parseia qualquer formato de lista de deck (PTCGL, Limitless, MYP PT-BR/EN, energias básicas).
deckRouter.post('/parse-text', requireAuth, (req, res) => {
  const parsed = parseTextBodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Lista inválida.' });
  }
  const result = parseDeckTextList(parsed.data.text);
  return res.json(result);
});

// POST /api/decks/import-myp
// Importa um deck público do MYP Cards por URL reutilizando curl-impersonate + proxy residencial.
deckRouter.post('/import-myp', requireAuth, async (req, res) => {
  const userId = String(req.currentUser!._id);
  if (!checkImportRateLimit(userId)) {
    return res.status(429).json({
      message: 'Muitas importações seguidas. Aguarde alguns minutos e tente novamente.',
    });
  }

  const parsed = importMypBodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Link do MYP inválido.' });
  }

  const normalizedUrl = parseMypDeckUrl(parsed.data.url);
  if (!normalizedUrl) {
    return res.status(400).json({
      message: 'Informe um link válido de Deck no MYP Cards (ex: https://mypcards.com/outros/produto/509288/nome-do-deck).',
    });
  }

  const controller = new AbortController();
  try {
    const { status, html } = await fetchMypHtml(normalizedUrl, controller.signal);
    if (status === 404) {
      return res.status(404).json({ message: 'Deck não encontrado no MYP Cards. Verifique se o link está público.' });
    }
    if (status >= 400) {
      return res.status(502).json({
        message: `Não foi possível ler o deck no MYP Cards agora (HTTP ${status}). Tente novamente em instantes.`,
      });
    }

    const deck = parseMypDeckHtml(html, normalizedUrl);
    if (deck.items.length === 0) {
      return res.status(422).json({
        message: 'Não encontramos uma decklist nessa página. Confirme se o link é de um Deck público do MYP Cards.',
      });
    }

    return res.json(deck);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Falha ao importar deck do MYP Cards.';
    return res.status(502).json({ message: msg });
  }
});
