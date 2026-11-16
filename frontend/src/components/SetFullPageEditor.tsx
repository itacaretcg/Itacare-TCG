import { useEffect, useState, useMemo } from 'react';
import {
  api,
  type Product,
  type PokemonEditionSummary,
  type CardHit,
  type Condition,
  type Language,
  type Rarity,
  type SellerProductInput,
  CONDITION_LABEL,
  LANGUAGE_LABEL,
} from '../lib/api';
import { ArrowLeftIcon, SearchIcon, CloseIcon, TagIcon } from './Icons';
import ImageZoom from './ImageZoom';

interface SetFullPageEditorProps {
  initialProduct?: Product | null;
  isAdmin?: boolean;
  onClose: () => void;
  onSaved: (p: Product | null, extraSinglesCount?: number, skippedNoPhotoCount?: number) => void;
}

const SET_GAMES = [
  { id: 'pokemon', label: 'Pokémon TCG', icon: '⚡' },
  { id: 'onepiece', label: 'One Piece Card Game', icon: '🏴‍☠️' },
  { id: 'lorcana', label: 'Disney Lorcana', icon: '✨' },
  { id: 'dbsfusion', label: 'DBS Fusion World', icon: '🐉' },
  { id: 'gundam', label: 'Gundam Card Game', icon: '🤖' },
];

const CONDITIONS: Condition[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];
const LANGUAGES: Language[] = ['pt', 'en', 'jp'];

const brl = (n: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);

function sanitizeRarity(r?: string): Rarity {
  const valid: Rarity[] = ['common', 'uncommon', 'rare', 'holo', 'ultra', 'secret'];
  if (r && valid.includes(r as Rarity)) return r as Rarity;
  const lower = (r || '').toLowerCase();
  if (lower.includes('secret') || lower.includes('sec') || lower.includes('special')) return 'secret';
  if (lower.includes('ultra') || lower.includes('super') || lower.includes('sr') || lower.includes('ex')) return 'ultra';
  if (lower.includes('holo')) return 'holo';
  if (lower.includes('rare') || lower.includes('r')) return 'rare';
  if (lower.includes('uncommon') || lower.includes('uc')) return 'uncommon';
  return 'common';
}

/**
 * Retorna o preço de referência real do card.
 * Prioriza a média de mercado do card (marketPrice.avg) ou mínimo (marketPrice.min).
 * Caso não haja cotação registrada no catálogo, aplica piso inteligente baseado na raridade.
 */
function getCardReferencePrice(c: CardHit): number {
  if (c.marketPrice?.avg && c.marketPrice.avg > 0) return c.marketPrice.avg;
  if (c.marketPrice?.min && c.marketPrice.min > 0) return c.marketPrice.min;
  const r = (c.rarity || '').toLowerCase();
  if (r.includes('secret') || r.includes('sec') || r.includes('special')) return 120.0;
  if (r.includes('ultra') || r.includes('super') || r.includes('sr') || r.includes('ex')) return 35.0;
  if (r.includes('holo') || r.includes('rare') || r.includes('r')) return 8.5;
  if (r.includes('uncommon') || r.includes('uc')) return 2.0;
  return 1.0;
}

export default function SetFullPageEditor({
  initialProduct,
  isAdmin = false,
  onClose,
  onSaved,
}: SetFullPageEditorProps) {
  const [game, setGame] = useState(initialProduct?.game || 'pokemon');
  const [selectedSet, setSelectedSet] = useState<PokemonEditionSummary | null>(null);
  const [isChangingSet, setIsChangingSet] = useState(!initialProduct);
  const [publishMode, setPublishMode] = useState<'set' | 'singles'>('set');

  // Sets list for search
  const [setSearchQuery, setSetSearchQuery] = useState('');
  const [setsList, setSetsList] = useState<PokemonEditionSummary[]>([]);
  const [loadingSets, setLoadingSets] = useState(false);

  // Cards in selected set
  const [cards, setCards] = useState<CardHit[]>([]);
  const [loadingCards, setLoadingCards] = useState(false);
  const [unselectedCardIds, setUnselectedCardIds] = useState<Set<string>>(new Set());
  const [cardQuantities, setCardQuantities] = useState<Record<string, number>>({});
  const [cardPrices, setCardPrices] = useState<Record<string, number>>({});
  // Texto digitado nos inputs de preço ainda não confirmado (ex.: "1." ou "12,5")
  const [cardPriceDrafts, setCardPriceDrafts] = useState<Record<string, string>>({});
  const [cardFilter, setCardFilter] = useState('');

  // Form values
  const [name, setName] = useState(initialProduct?.name || '');
  const [price, setPrice] = useState(initialProduct?.price || 0);
  const [isPriceCustomized, setIsPriceCustomized] = useState(Boolean(initialProduct?.price));
  const [stock, setStock] = useState(initialProduct?.stock ?? 1);
  const [condition, setCondition] = useState<Condition>(initialProduct?.condition || 'NM');
  const [language, setLanguage] = useState<Language>((initialProduct?.cardLanguage as Language) || 'pt');
  const [missingCards, setMissingCards] = useState(initialProduct?.missingCards || '');
  const [description, setDescription] = useState(initialProduct?.description || '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const totalCardsCount = cards.length || selectedSet?.totalCards || 0;
  const includedCardsCount = Math.max(0, (cards.length || totalCardsCount) - unselectedCardIds.size);
  const isComplete = totalCardsCount > 0 && unselectedCardIds.size === 0 && includedCardsCount === totalCardsCount;
  const mode = initialProduct ? 'set' : publishMode;

  // Preço efetivo de uma carta: valor editado pelo vendedor ou cotação de mercado
  const priceOf = (c: CardHit): number => cardPrices[c.id] ?? getCardReferencePrice(c);

  // Calcula a soma real e impecável dos preços das cartas inclusas
  const calculateMarketPrice = (
    unselectedSet: Set<string>,
    cardList = cards,
    priceMap: Record<string, number> = cardPrices,
  ) => {
    let sum = 0;
    for (const c of cardList) {
      if (!unselectedSet.has(c.id)) {
        sum += priceMap[c.id] ?? getCardReferencePrice(c);
      }
    }
    return Math.round(sum * 100) / 100;
  };

  // Cotação somada total das cartas inclusas
  const totalMarketPrice = useMemo(() => {
    return calculateMarketPrice(unselectedCardIds, cards);
  }, [cards, unselectedCardIds, cardPrices]);

  // Helper para atualizar títulos e missingCards de forma consistente
  const updateTitlesAndMissing = (unselectedSet: Set<string>, cardList = cards) => {
    const newIncluded = Math.max(0, cardList.length - unselectedSet.size);
    const missingList = cardList.filter((c) => unselectedSet.has(c.id));
    const autoMissing =
      missingList.length === 0
        ? ''
        : `Faltam ${missingList.length} carta(s): ${missingList.map((c) => `#${c.number} ${c.name}`).join(', ')}. Demais ${newIncluded} cartas inclusas.`;

    setMissingCards(autoMissing);
    const setNameLabel = selectedSet?.name || initialProduct?.setName || '';
    if (unselectedSet.size === 0) {
      setName(`Set Completo: ${setNameLabel}${cardList.length ? ` (${cardList.length} Cartas)` : ''}`);
    } else {
      setName(`Set Incompleto: ${setNameLabel} (${newIncluded}/${cardList.length} Cartas)`);
    }
  };

  // Load sets when game or query changes
  useEffect(() => {
    let cancelled = false;
    setLoadingSets(true);
    const timer = setTimeout(() => {
      api
        .searchSets(setSearchQuery, game)
        .then((res) => {
          if (!cancelled) setSetsList(res.items || []);
        })
        .catch(() => {
          if (!cancelled) setSetsList([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingSets(false);
        });
    }, setSearchQuery ? 250 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [game, setSearchQuery]);

  // Load cards when selected set changes
  useEffect(() => {
    const targetRef = selectedSet?.setRef || selectedSet?.id || initialProduct?.catalogRef;
    const targetName = selectedSet?.name || initialProduct?.setName;
    if (!targetRef && !targetName) return;

    let cancelled = false;
    setLoadingCards(true);
    setError('');

    const queryRef = targetRef || `set:${targetName}`;
    api
      .cardsBySet(queryRef, 1, 500)
      .then((res) => {
        if (cancelled) return;
        const fetched = res.items || [];
        setCards(fetched);

        const initialQtyMap: Record<string, number> = {};
        for (const c of fetched) {
          initialQtyMap[c.id] = 1;
        }
        const initialPriceMap: Record<string, number> = {};
        for (const c of fetched) initialPriceMap[c.id] = getCardReferencePrice(c);

        const missingSet = new Set<string>();
        // Se estiver editando e já tiver missingCards, identifica as faltantes
        if (initialProduct?.missingCards && fetched.length > 0) {
          const lower = initialProduct.missingCards.toLowerCase();
          for (const c of fetched) {
            const num = c.number.split('/')[0]?.replace(/^0+/, '') || '';
            if (num && lower.includes(num)) {
              missingSet.add(c.id);
              initialQtyMap[c.id] = 0;
            } else if (lower.includes(c.name.toLowerCase())) {
              missingSet.add(c.id);
              initialQtyMap[c.id] = 0;
            }
          }
          if (missingSet.size > 0) {
            setUnselectedCardIds(missingSet);
          }
        }

        setCardPrices(initialPriceMap);
        setCardQuantities(initialQtyMap);

        // Se estiver criando um novo anúncio ou o usuário não tiver customizado o preço
        if (!initialProduct?.price && !isPriceCustomized) {
          const sum = calculateMarketPrice(missingSet, fetched, initialPriceMap);
          setPrice(sum);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message || 'Erro ao carregar cartas da coleção');
      })
      .finally(() => {
        if (!cancelled) setLoadingCards(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSet, initialProduct]);

  // Pick set handler: define a coleção e aguarda o carregamento das cartas reais
  const handlePickSet = (s: PokemonEditionSummary) => {
    setSelectedSet(s);
    setIsChangingSet(false);
    const defaultName = `Set Completo: ${s.name}${s.totalCards ? ` (${s.totalCards} Cartas)` : ''}`;
    setName(defaultName);
    setDescription(`Coleção oficial de ${s.name}${s.totalCards ? ` contendo as cartas da edição` : ''}.`);
    setUnselectedCardIds(new Set());
    setCardQuantities({});
    setCardPrices({});
    setCardPriceDrafts({});
    setMissingCards('');
    setIsPriceCustomized(false);
  };

  // Informações de cartas repetidas para cadastro automático avulso
  const excessCardsInfo = useMemo(() => {
    let totalExcessUnits = 0;
    let cardsWithExcess = 0;
    for (const c of cards) {
      const isInc = !unselectedCardIds.has(c.id);
      const qty = cardQuantities[c.id] ?? (isInc ? 1 : 0);
      const excess = isInc ? Math.max(0, qty - 1) : Math.max(0, qty);
      if (excess > 0) {
        totalExcessUnits += excess;
        cardsWithExcess += 1;
      }
    }
    return { totalExcessUnits, cardsWithExcess };
  }, [cards, unselectedCardIds, cardQuantities]);

  // Contagem de cartas avulsas selecionadas (modo "Apenas Avulsas")
  const singlesSelectedCount = useMemo(() => {
    let n = 0;
    for (const c of cards) {
      const isInc = !unselectedCardIds.has(c.id);
      const qty = cardQuantities[c.id] ?? (isInc ? 1 : 0);
      if (isInc && qty > 0) n++;
    }
    return n;
  }, [cards, unselectedCardIds, cardQuantities]);

  // Alterna inclusão da carta e recalcula preço ao vivo de forma inteligente
  const toggleCard = (cardId: string) => {
    const card = cards.find((c) => c.id === cardId);
    const cardPrice = card ? priceOf(card) : 0;
    const isCurrentlyInc = !unselectedCardIds.has(cardId);

    const next = new Set(unselectedCardIds);
    if (isCurrentlyInc) {
      next.add(cardId);
    } else {
      next.delete(cardId);
    }

    setUnselectedCardIds(next);
    updateTitlesAndMissing(next);

    if (isCurrentlyInc) {
      setCardQuantities((prev) => ({ ...prev, [cardId]: 0 }));
    } else {
      setCardQuantities((prev) => ({ ...prev, [cardId]: Math.max(1, prev[cardId] || 1) }));
    }

    if (!isPriceCustomized) {
      // Recálculo exato e limpo: soma direta de todas as cartas restantes
      setPrice(calculateMarketPrice(next));
    } else {
      // Ajuste proporcional quando o usuário alterou o preço manualmente
      if (isCurrentlyInc) {
        setPrice((prev) => Math.max(0, Math.round((prev - cardPrice) * 100) / 100));
      } else {
        setPrice((prev) => Math.round((prev + cardPrice) * 100) / 100);
      }
    }
  };

  // Ajuste de quantidade: sincroniza inclusão no set e recalcula preço ao vivo
  const handleQuantityChange = (cardId: string, rawQty: number) => {
    const qty = Math.max(0, Math.min(99, Math.trunc(rawQty) || 0));
    const card = cards.find((c) => c.id === cardId);
    const cardPrice = card ? priceOf(card) : 0;
    const wasIncluded = !unselectedCardIds.has(cardId);

    setCardQuantities((prev) => ({ ...prev, [cardId]: qty }));

    const next = new Set(unselectedCardIds);
    let changedInclusion = false;

    if (qty === 0 && wasIncluded) {
      next.add(cardId);
      changedInclusion = true;
    } else if (qty >= 1 && !wasIncluded) {
      next.delete(cardId);
      changedInclusion = true;
    }

    if (changedInclusion) {
      setUnselectedCardIds(next);
      updateTitlesAndMissing(next);

      if (!isPriceCustomized) {
        setPrice(calculateMarketPrice(next));
      } else {
        if (qty === 0) {
          setPrice((prev) => Math.max(0, Math.round((prev - cardPrice) * 100) / 100));
        } else {
          setPrice((prev) => Math.round((prev + cardPrice) * 100) / 100);
        }
      }
    }
  };

  // Edição do preço por carta: recalcula o preço do set se ele não foi customizado
  const handleCardPriceChange = (cardId: string, rawPrice: number) => {
    const sanitized = Math.max(0, Math.round((rawPrice || 0) * 100) / 100);
    const nextPrices = { ...cardPrices, [cardId]: sanitized };
    setCardPrices(nextPrices);
    if (!isPriceCustomized) {
      setPrice(calculateMarketPrice(unselectedCardIds, cards, nextPrices));
    }
  };

  const selectAll = () => {
    const emptySet = new Set<string>();
    setUnselectedCardIds(emptySet);
    updateTitlesAndMissing(emptySet);
    setCardQuantities((prev) => {
      const next = { ...prev };
      for (const c of cards) {
        if (!next[c.id] || next[c.id] < 1) {
          next[c.id] = 1;
        }
      }
      return next;
    });
    setPrice(calculateMarketPrice(emptySet));
    setIsPriceCustomized(false);
  };

  const deselectAll = () => {
    const allCardIds = new Set(cards.map((c) => c.id));
    setUnselectedCardIds(allCardIds);
    updateTitlesAndMissing(allCardIds);
    setCardQuantities((prev) => {
      const next = { ...prev };
      for (const c of cards) {
        next[c.id] = 0;
      }
      return next;
    });
    setPrice(0);
    setIsPriceCustomized(false);
  };

  const filteredCards = useMemo(() => {
    if (!cardFilter.trim()) return cards;
    const term = cardFilter.trim().toLowerCase();
    return cards.filter(
      (c) =>
        c.name.toLowerCase().includes(term) ||
        c.number.toLowerCase().includes(term) ||
        c.rarity.toLowerCase().includes(term)
    );
  }, [cards, cardFilter]);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (mode === 'set') {
      if (!name.trim()) {
        setError('Informe o título do anúncio');
        return;
      }
      if (price <= 0) {
        setError('Informe um preço válido para o set');
        return;
      }
    }

    // Valida preço > 0 pras cartas que realmente vão virar anúncio antes de chamar a API —
    // um preço zerado/inválido passa batido na tela mas é rejeitado em silêncio pelo backend.
    if (mode === 'singles') {
      const invalidCards = cards.filter((c) => {
        const isInc = !unselectedCardIds.has(c.id);
        const qty = cardQuantities[c.id] ?? (isInc ? 1 : 0);
        return isInc && qty >= 1 && priceOf(c) <= 0;
      });
      if (invalidCards.length > 0) {
        const names = invalidCards.slice(0, 5).map((c) => `#${c.number} ${c.name}`).join(', ');
        const extra = invalidCards.length > 5 ? ` e mais ${invalidCards.length - 5} carta(s)` : '';
        setError(`Defina um preço maior que zero para: ${names}${extra}.`);
        return;
      }
      // Safeguard: evita publicar a coleção inteira como avulsas por engano (todas as cartas
      // vêm marcadas por padrão). Confirmação explícita antes de criar N anúncios reais.
      if (singlesSelectedCount > 0 && !window.confirm(`Publicar ${singlesSelectedCount} anúncio(s) avulso(s)?`)) {
        return;
      }
    } else {
      const invalidExcessCards = cards.filter((c) => {
        const isInc = !unselectedCardIds.has(c.id);
        const qty = cardQuantities[c.id] ?? (isInc ? 1 : 0);
        const excess = isInc ? Math.max(0, qty - 1) : Math.max(0, qty);
        return excess > 0 && priceOf(c) <= 0;
      });
      if (invalidExcessCards.length > 0) {
        const names = invalidExcessCards.slice(0, 5).map((c) => `#${c.number} ${c.name}`).join(', ');
        const extra = invalidExcessCards.length > 5 ? ` e mais ${invalidExcessCards.length - 5} carta(s)` : '';
        setError(`Defina um preço maior que zero para as cartas excedentes: ${names}${extra}.`);
        return;
      }
    }

    setSaving(true);
    setError('');

    const targetSetRef = selectedSet?.setRef || selectedSet?.id || initialProduct?.catalogRef || '';
    const targetSetName = selectedSet?.name || initialProduct?.setName || '';
    const targetImg = selectedSet?.logoUrl || selectedSet?.symbolUrl || initialProduct?.imageUrl || '';

    if (mode === 'singles') {
      const singleItems: Omit<SellerProductInput, 'category'>[] = [];
      let skippedNoPhotoCount = 0;
      for (const c of cards) {
        const isInc = !unselectedCardIds.has(c.id);
        if (!isInc) continue;
        const qty = cardQuantities[c.id] ?? 1;
        if (qty <= 0) continue;
        if (!c.imageUrl) {
          skippedNoPhotoCount += qty;
          continue;
        }
        singleItems.push({
          name: c.name,
          description: `Carta avulsa da coleção ${targetSetName}.`,
          price: priceOf(c),
          type: 'colorless',
          condition,
          rarity: sanitizeRarity(c.rarity),
          setName: targetSetName,
          cardNumber: c.number,
          stock: qty,
          imageUrl: c.imageUrl,
          imageZoomUrl: c.imageLarge || c.imageUrl,
          catalogRef: `card:${c.id}`,
          game,
          cardLanguage: language,
          variant: 'normal',
        });
      }
      if (singleItems.length === 0) {
        setError('Selecione ao menos uma carta avulsa (com quantidade maior que 0 e foto confirmada) para publicar.');
        setSaving(false);
        return;
      }
      try {
        const result = await api.bulkCreateProducts(singleItems);
        if (result.errors.length > 0) {
          console.error('Falha ao publicar parte das cartas avulsas:', result.errors);
        }
        // Dobra os erros do backend no mesmo contador de "não publicadas" que a falta de foto
        // já usa — pro vendedor, ambos são a mesma notícia: menos anúncios saíram do que ele pediu.
        onSaved(null, result.created.length, skippedNoPhotoCount + result.errors.length);
        onClose();
      } catch (err) {
        setError((err as Error).message || 'Falha ao publicar as cartas avulsas');
      } finally {
        setSaving(false);
      }
      return;
    }

    const payload: any = {
      name: name.trim(),
      game,
      category: 'set',
      setName: targetSetName,
      cardNumber: `${includedCardsCount}/${totalCardsCount || cards.length} cartas`,
      catalogRef: targetSetRef,
      imageUrl: targetImg,
      imageZoomUrl: targetImg,
      price,
      // Editar um set já existente respeita o estoque digitado (0 inclusive — zera o anúncio
      // de propósito); só um anúncio novo exige pelo menos 1 unidade pra não nascer morto.
      stock: initialProduct ? Math.max(0, stock) : Math.max(1, stock),
      condition,
      cardLanguage: language,
      missingCards: missingCards.trim(),
      description: description.trim(),
    };

    try {
      let saved: Product;
      if (initialProduct?.id) {
        saved = isAdmin
          ? await api.adminUpdateProduct(initialProduct.id, payload)
          : await api.updateProduct(initialProduct.id, payload);
      } else {
        saved = isAdmin
          ? await api.adminCreateProduct(payload)
          : await api.createProduct(payload);
      }

      // Identifica cartas excedentes para cadastro automático como avulsas. Carta sem foto
      // confirmada no catálogo oficial NUNCA vira anúncio sozinha: o catálogo tem numerações
      // conflitantes entre fontes pra sets especiais (ex.: "30th Celebration"), então arriscar
      // um "melhor achado" por nome/número pode colocar a foto de uma carta ERRADA no anúncio —
      // pior pro comprador do que simplesmente não publicar essa carta ainda.
      const excessItems: Omit<SellerProductInput, 'category'>[] = [];
      let totalExcessUnits = 0;
      let skippedNoPhotoCount = 0;

      for (const c of cards) {
        const isInc = !unselectedCardIds.has(c.id);
        const qty = cardQuantities[c.id] ?? (isInc ? 1 : 0);
        const excess = isInc ? Math.max(0, qty - 1) : Math.max(0, qty);
        if (excess > 0) {
          if (!c.imageUrl) {
            skippedNoPhotoCount += excess;
            continue;
          }
          const cardRefPrice = priceOf(c);
          excessItems.push({
            name: c.name,
            description: `Carta avulsa da coleção ${targetSetName}.`,
            price: cardRefPrice,
            type: 'colorless',
            condition,
            rarity: sanitizeRarity(c.rarity),
            setName: targetSetName,
            cardNumber: c.number,
            stock: excess,
            imageUrl: c.imageUrl,
            imageZoomUrl: c.imageLarge || c.imageUrl,
            catalogRef: `card:${c.id}`,
            game,
            cardLanguage: language,
            variant: 'normal',
          });
          totalExcessUnits += excess;
        }
      }

      if (excessItems.length > 0) {
        try {
          await api.bulkCreateProducts(excessItems);
        } catch (bulkErr) {
          console.error('Falha ao cadastrar cartas avulsas extras:', bulkErr);
        }
      }

      onSaved(saved, totalExcessUnits, skippedNoPhotoCount);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Falha ao salvar anúncio do set');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="set-fullscreen-editor">
      {/* Top Header Bar */}
      <header className="set-fullscreen-header">
        <div className="set-fullscreen-header-left">
          <button type="button" className="btn btn-outline btn-sm set-back-btn" onClick={onClose}>
            <ArrowLeftIcon /> Voltar
          </button>
          <div>
            <h2 className="set-fullscreen-title">
              {initialProduct ? 'Editar Anúncio de Set' : 'Vender Set Completo'}
            </h2>
            <span className="set-fullscreen-subtitle">
              {selectedSet?.name || initialProduct?.setName || 'Selecione uma coleção oficial'}
            </span>
          </div>
        </div>

        <div className="set-fullscreen-header-right">
          <div className="set-header-pill">
            {mode === 'singles' ? (
              <span className="pill ativo">{singlesSelectedCount} carta(s) avulsa(s) selecionada(s)</span>
            ) : (
              <>
                <span className={`pill ${isComplete ? 'ativo' : 'pendente'}`}>
                  {isComplete ? '✓ 100% Completo' : `⚠️ ${includedCardsCount}/${totalCardsCount} cartas`}
                </span>
                <strong className="set-header-price">{brl(price || totalMarketPrice || 0)}</strong>
              </>
            )}
          </div>
          <button
            type="button"
            className="btn btn-gold set-publish-header-btn"
            onClick={() => handleSubmit()}
            disabled={saving || (!selectedSet && !initialProduct)}
          >
            {saving ? 'Publicando...' : mode === 'singles' ? '✓ Publicar Avulsas' : '✓ Publicar Anúncio'}
          </button>
        </div>
      </header>

      {error && <div className="set-editor-error-alert">{error}</div>}

      {/* Main Body: 2 Columns */}
      <div className="set-fullscreen-body">
        {/* Left Column: Settings and Controls */}
        <aside className="set-fullscreen-sidebar">
          {/* Card Game selection */}
          <div className="set-sidebar-block">
            <label className="set-sidebar-label">Card Game (TCG)</label>
            <div className="set-game-tabs-row">
              {SET_GAMES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={`chip ${game === g.id ? 'on' : ''}`}
                  onClick={() => {
                    setGame(g.id);
                    setIsChangingSet(true);
                  }}
                >
                  <span>{g.icon}</span> {g.label}
                </button>
              ))}
            </div>
          </div>

          {/* Set Selector / Switcher */}
          <div className="set-sidebar-block">
            <div className="set-sidebar-header-row">
              <label className="set-sidebar-label">Coleção Oficial</label>
              {(selectedSet || initialProduct) && !isChangingSet && (
                <button
                  type="button"
                  className="table-btn"
                  onClick={() => setIsChangingSet(true)}
                  style={{ fontSize: '0.78rem' }}
                >
                  Trocar Coleção
                </button>
              )}
            </div>

            {isChangingSet ? (
              <div className="set-picker-compact-box">
                <label className="mini-search" style={{ width: '100%', marginBottom: 8 }}>
                  <SearchIcon />
                  <input
                    placeholder="Buscar coleção (ex: 30 Anos, 151, OP-09)..."
                    value={setSearchQuery}
                    onChange={(e) => setSetSearchQuery(e.target.value)}
                    autoFocus
                  />
                  {setSearchQuery && (
                    <button type="button" className="icon-btn" onClick={() => setSetSearchQuery('')}>
                      <CloseIcon />
                    </button>
                  )}
                </label>

                {loadingSets && <p className="muted small">Buscando coleções...</p>}
                {!loadingSets && setsList.length === 0 && (
                  <p className="muted small">Nenhuma coleção encontrada.</p>
                )}

                <div className="set-picker-compact-list">
                  {setsList.slice(0, 15).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="set-picker-compact-item"
                      onClick={() => handlePickSet(s)}
                    >
                      <span className="set-picker-compact-logo">
                        {s.logoUrl || s.symbolUrl ? (
                          <img src={(s.logoUrl || s.symbolUrl)!} alt="" />
                        ) : (
                          <TagIcon />
                        )}
                      </span>
                      <div className="set-picker-compact-info">
                        <strong>{s.name}</strong>
                        <small className="muted">{s.totalCards ? `${s.totalCards} cartas` : s.code}</small>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="set-selected-card-preview">
                <div className="set-selected-thumb">
                  {selectedSet?.logoUrl || selectedSet?.symbolUrl || initialProduct?.imageUrl ? (
                    <img
                      src={(selectedSet?.logoUrl || selectedSet?.symbolUrl || initialProduct?.imageUrl)!}
                      alt=""
                    />
                  ) : (
                    <TagIcon />
                  )}
                </div>
                <div className="set-selected-meta">
                  <strong>{selectedSet?.name || initialProduct?.setName}</strong>
                  <span className="muted small">
                    {totalCardsCount} cartas no catálogo oficial
                  </span>
                </div>
              </div>
            )}
          </div>

          {!initialProduct && (
            <div className="set-sidebar-block">
              <label className="set-sidebar-label">Modo de Publicação</label>
              <div className="set-publish-mode-toggle">
                <button type="button" className={`chip ${publishMode === 'set' ? 'on' : ''}`} onClick={() => setPublishMode('set')}>
                  📦 Set
                </button>
                <button type="button" className={`chip ${publishMode === 'singles' ? 'on' : ''}`} onClick={() => setPublishMode('singles')}>
                  🃏 Apenas Avulsas
                </button>
              </div>
              <small className="muted" style={{ display: 'block', marginTop: 4 }}>
                {publishMode === 'set'
                  ? 'Cria o anúncio do set. Cartas com quantidade maior que 1 viram avulsas automaticamente.'
                  : 'Não cria anúncio de set — cada carta marcada vira um anúncio avulso, com a quantidade escolhida como estoque.'}
              </small>
            </div>
          )}

          {/* Form fields */}
          {mode === 'set' && (
            <div className="set-sidebar-block">
              <label className="set-sidebar-label">Título do Anúncio</label>
              <input
                className="set-sidebar-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Set Completo: ..."
                required
              />
            </div>
          )}

          {mode === 'set' && (
            <div className="set-sidebar-block">
              <div className="set-sidebar-header-row">
                <label className="set-sidebar-label">Preço do Set (R$)</label>
                {totalMarketPrice > 0 && (
                  <button
                    type="button"
                    className="table-btn ok"
                    style={{ fontSize: '0.76rem' }}
                    onClick={() => {
                      setPrice(totalMarketPrice);
                      setIsPriceCustomized(false);
                    }}
                    title="Aplica a soma dos preços de referência das cartas inclusas"
                  >
                    ✨ Cotação: {brl(totalMarketPrice)}
                  </button>
                )}
              </div>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="set-sidebar-input price-input"
                value={price || ''}
                onChange={(e) => {
                  setPrice(parseFloat(e.target.value) || 0);
                  setIsPriceCustomized(true);
                }}
                placeholder="0,00"
                required
              />
            </div>
          )}

          {mode === 'set' && excessCardsInfo.totalExcessUnits > 0 && (
            <div className="set-excess-notice-box">
              <span className="set-excess-notice-icon">📦</span>
              <div className="set-excess-notice-content">
                <strong>{excessCardsInfo.totalExcessUnits} cartas avulsas extras</strong>
                <p>
                  {excessCardsInfo.cardsWithExcess} carta(s) com quantidade superior a 1 unidade. 1 unidade fica no anúncio do set e as outras {excessCardsInfo.totalExcessUnits} unidades serão cadastradas automaticamente na sua loja como avulsas.
                </p>
              </div>
            </div>
          )}

          <div className="set-sidebar-row-2">
            {mode === 'set' && (
              <div className="set-sidebar-block">
                <label className="set-sidebar-label">Estoque (Sets)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  className="set-sidebar-input"
                  value={stock}
                  onChange={(e) => {
                    const v = e.target.value;
                    const n = parseInt(v, 10);
                    setStock(v === '' ? 0 : Number.isNaN(n) ? 0 : Math.max(0, n));
                  }}
                />
              </div>
            )}
            <div className="set-sidebar-block" style={{ gridColumn: mode === 'set' ? undefined : '1 / -1' }}>
              <label className="set-sidebar-label">Condição Geral</label>
              <select
                className="set-sidebar-select"
                value={condition}
                onChange={(e) => setCondition(e.target.value as Condition)}
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c} - {CONDITION_LABEL[c]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="set-sidebar-block">
            <label className="set-sidebar-label">Idioma Predominante</label>
            <select
              className="set-sidebar-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {LANGUAGE_LABEL[l]}
                </option>
              ))}
            </select>
          </div>

          {mode === 'set' && (
            <div className="set-sidebar-block">
              <label className="set-sidebar-label">
                Cartas Faltantes / Observações
                {unselectedCardIds.size > 0 && (
                  <span className="badge-missing-count">{unselectedCardIds.size} faltando</span>
                )}
              </label>
              <textarea
                className="set-sidebar-textarea"
                rows={3}
                value={missingCards}
                onChange={(e) => setMissingCards(e.target.value)}
                placeholder="Lista gerada automaticamente ao desmarcar cartas ao lado..."
              />
              <small className="muted" style={{ display: 'block', marginTop: 4 }}>
                Exibido com destaque para os compradores caso o set esteja incompleto.
              </small>
            </div>
          )}

          <button
            type="button"
            className="btn btn-gold btn-block set-sidebar-submit-btn"
            onClick={() => handleSubmit()}
            disabled={saving || (!selectedSet && !initialProduct)}
          >
            {saving ? 'Salvando...' : mode === 'singles' ? '✓ Publicar Avulsas' : '✓ Salvar e Publicar Set'}
          </button>
        </aside>

        {/* Right Area: Large Full-Width Card Checklist Table */}
        <main className="set-fullscreen-main">
          <div className="set-main-toolbar">
            <div className="set-main-search">
              <SearchIcon />
              <input
                placeholder="Filtrar cartas da lista por nome, número ou raridade (ex: Charizard, 085, Secret)..."
                value={cardFilter}
                onChange={(e) => setCardFilter(e.target.value)}
              />
              {cardFilter && (
                <button type="button" className="icon-btn" onClick={() => setCardFilter('')}>
                  <CloseIcon />
                </button>
              )}
            </div>

            <div className="set-main-actions">
              <button type="button" className="table-btn ok" onClick={selectAll}>
                ✓ Marcar Todas Inclusas
              </button>
              <button type="button" className="table-btn" onClick={deselectAll}>
                ✕ Desmarcar Todas
              </button>
            </div>
          </div>

          {loadingCards && (
            <div className="set-main-loading">
              <div className="admin-empty-icon">⏳</div>
              <p>Carregando todas as cartas oficiais da coleção...</p>
            </div>
          )}

          {!loadingCards && (!selectedSet && !initialProduct) && (
            <div className="set-main-empty-prompt">
              <TagIcon />
              <h3>Nenhuma coleção selecionada</h3>
              <p className="muted">Selecione uma coleção ao lado para carregar a lista completa de cartas.</p>
            </div>
          )}

          {!loadingCards && cards.length > 0 && (
            <div className="set-main-table-wrap">
              <table className="set-main-table">
                <thead>
                  <tr>
                    <th style={{ width: 44, textAlign: 'center' }}>Inclusa</th>
                    <th style={{ width: 88, textAlign: 'center' }}>Qtd</th>
                    <th style={{ width: 56 }}>Card</th>
                    <th style={{ width: 100 }}>Nº</th>
                    <th>Nome da Carta</th>
                    <th style={{ width: 130 }}>Raridade</th>
                    <th style={{ width: 140, textAlign: 'right' }}>Ref. Mercado</th>
                    <th style={{ width: 110, textAlign: 'center' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCards.map((c) => {
                    const isInc = !unselectedCardIds.has(c.id);
                    const qty = cardQuantities[c.id] ?? (isInc ? 1 : 0);
                    const excess = isInc ? Math.max(0, qty - 1) : Math.max(0, qty);

                    return (
                      <tr
                        key={c.id}
                        className={`set-table-row ${isInc ? 'is-inc' : 'is-miss'}`}
                        onClick={() => toggleCard(c.id)}
                      >
                        <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isInc}
                            onChange={() => toggleCard(c.id)}
                            aria-label={`Incluir ${c.name} no set`}
                          />
                        </td>
                        <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                          <div className="set-table-qty-container">
                            <input
                              type="number"
                              min={0}
                              max={99}
                              className={`set-table-qty-input ${excess > 0 ? 'has-excess' : ''}`}
                              value={qty}
                              onChange={(e) => handleQuantityChange(c.id, parseInt(e.target.value, 10) || 0)}
                              aria-label={`Quantidade de ${c.name}`}
                            />
                            {mode === 'set' && excess > 0 && (
                              <span
                                className="set-table-excess-tag"
                                title={`${excess} unidade(s) extra(s) serão cadastradas como carta avulsa`}
                              >
                                +{excess} avulsa{excess > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                        </td>
                        <td onClick={(e) => e.stopPropagation()} title="Clique para ampliar a carta">
                          {c.imageUrl ? (
                            <ImageZoom
                              src={c.imageUrl}
                              zoomSrc={c.imageLarge || c.imageUrl}
                              alt={`${c.name} · #${c.number}`}
                              className="set-table-thumb-zoom"
                            />
                          ) : (
                            <span className="set-table-thumb" />
                          )}
                        </td>
                        <td>
                          <span className="set-table-num">#{c.number}</span>
                        </td>
                        <td>
                          <strong className="set-table-name">{c.name}</strong>
                        </td>
                        <td>
                          <span className="set-table-rarity">{c.rarity || 'Normal'}</span>
                        </td>
                        <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            inputMode="decimal"
                            className="set-table-price-input"
                            value={cardPriceDrafts[c.id] ?? priceOf(c).toFixed(2)}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setCardPriceDrafts((prev) => ({ ...prev, [c.id]: raw }));
                              handleCardPriceChange(c.id, parseFloat(raw.replace(',', '.')) || 0);
                            }}
                            onBlur={() =>
                              setCardPriceDrafts((prev) => {
                                const next = { ...prev };
                                delete next[c.id];
                                return next;
                              })
                            }
                            aria-label={`Preço de ${c.name}`}
                          />
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className={`pill ${isInc ? 'ativo' : 'inativo'}`}>
                            {isInc ? 'Inclusa ✓' : 'Faltando ⚠️'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredCards.length === 0 && (
                    <tr>
                      <td colSpan={8} className="empty" style={{ padding: 32, textAlign: 'center' }}>
                        Nenhuma carta encontrada para "{cardFilter}".
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
