/**
 * Gestion de la persistance dans localStorage :
 * - Collection de cartes obtenues
 * - Deck actif (20 cartes max, 2 exemplaires max par carte)
 * - Statistiques et préférences audio
 */

((ns) => {
  const {
    CARDS,
    CARD_BY_ID,
    DEFAULT_STARTER_DECK,
    STARTER_COLLECTION,
  } = ns;

const STORAGE_KEY = 'uma_tcg_pocket_save_v2';

function createInitialState() {
  return {
    collection: { ...STARTER_COLLECTION },
    deck: [...DEFAULT_STARTER_DECK],
    stats: {
      packsOpened: 0,
      battlesPlayed: 0,
      battlesWon: 0,
    },
    muted: false,
  };
}

class StorageEngine {
  constructor() {
    this.state = this._load();
    this.listeners = new Set();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const init = createInitialState();
        this._persist(init);
        return init;
      }
      const parsed = JSON.parse(raw);
      const base = createInitialState();
      return {
        collection: parsed.collection || base.collection,
        deck: Array.isArray(parsed.deck) ? parsed.deck.filter((id) => Boolean(CARD_BY_ID[id])) : base.deck,
        stats: { ...base.stats, ...(parsed.stats || {}) },
        muted: Boolean(parsed.muted),
      };
    } catch {
      return createInitialState();
    }
  }

  _persist(nextState = this.state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch {
      // Ignore quota errors silently
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _notify() {
    this.listeners.forEach((fn) => fn(this.state));
  }

  getState() {
    return this.state;
  }

  getOwnedCount(cardId) {
    return this.state.collection[cardId] || 0;
  }

  getUniqueOwnedCount() {
    return CARDS.filter((c) => (this.state.collection[c.id] || 0) > 0).length;
  }

  getTotalCardsOwned() {
    return Object.values(this.state.collection).reduce((sum, n) => sum + n, 0);
  }

  /**
   * Ajoute un lot de cartes (ex: 5 cartes d'un booster) et retourne quelles cartes sont nouvelles.
   */
  addBoosterCards(cards) {
    const newIds = [];
    for (const card of cards) {
      const prev = this.state.collection[card.id] || 0;
      if (prev === 0 && !newIds.includes(card.id)) {
        newIds.push(card.id);
      }
      this.state.collection[card.id] = prev + 1;
    }
    this.state.stats.packsOpened += 1;
    this._persist();
    this._notify();
    return newIds;
  }

  getDeck() {
    return [...this.state.deck];
  }

  getDeckCounts() {
    const counts = {};
    for (const id of this.state.deck) {
      counts[id] = (counts[id] || 0) + 1;
    }
    return counts;
  }

  setDeck(cardIds) {
    this.state.deck = [...cardIds].slice(0, 20);
    this._persist();
    this._notify();
  }

  addCardToDeck(cardId) {
    const owned = this.getOwnedCount(cardId);
    const inDeck = this.state.deck.filter((id) => id === cardId).length;
    if (this.state.deck.length >= 20) return { ok: false, reason: 'Deck complet (20/20 cartes max).' };
    if (inDeck >= 2) return { ok: false, reason: 'Maximum 2 exemplaires d’une même carte.' };
    if (inDeck >= owned) return { ok: false, reason: 'Vous ne possédez pas d’exemplaire supplémentaire.' };

    this.state.deck.push(cardId);
    this._persist();
    this._notify();
    return { ok: true };
  }

  removeCardFromDeck(cardId) {
    const idx = this.state.deck.lastIndexOf(cardId);
    if (idx === -1) return false;
    this.state.deck.splice(idx, 1);
    this._persist();
    this._notify();
    return true;
  }

  resetStarterDeck() {
    // Assure que le joueur possède au moins les cartes du deck de départ
    for (const [id, count] of Object.entries(STARTER_COLLECTION)) {
      if ((this.state.collection[id] || 0) < count) {
        this.state.collection[id] = count;
      }
    }
    this.state.deck = [...DEFAULT_STARTER_DECK];
    this._persist();
    this._notify();
  }

  clearDeck() {
    this.state.deck = [];
    this._persist();
    this._notify();
  }

  autoFillDeck() {
    const current = [...this.state.deck];
    const counts = {};
    for (const id of current) counts[id] = (counts[id] || 0) + 1;

    // Priorité aux Uma Musume les plus fortes possédées, puis cartes Support
    const sorted = [...CARDS].sort((a, b) => {
      if (a.type === 'Support' && b.type !== 'Support') return 1;
      if (a.type !== 'Support' && b.type === 'Support') return -1;
      return (b.hp || 0) - (a.hp || 0);
    });

    for (const card of sorted) {
      if (current.length >= 20) break;
      const owned = this.getOwnedCount(card.id);
      const limit = Math.min(2, owned);
      while ((counts[card.id] || 0) < limit && current.length < 20) {
        current.push(card.id);
        counts[card.id] = (counts[card.id] || 0) + 1;
      }
    }

    this.setDeck(current);
    return current;
  }

  validateDeck(deckIds = this.state.deck) {
    if (deckIds.length !== 20) {
      return {
        valid: false,
        reason: `Le deck doit contenir exactement 20 cartes (actuellement ${deckIds.length}/20).`,
      };
    }
    const umaCount = deckIds.filter((id) => CARD_BY_ID[id]?.type !== 'Support').length;
    if (umaCount < 2) {
      return {
        valid: false,
        reason: 'Le deck doit contenir au moins 2 cartes Uma Musume.',
      };
    }
    return { valid: true, reason: 'Deck prêt pour la course !' };
  }

  recordBattleResult(won) {
    this.state.stats.battlesPlayed += 1;
    if (won) this.state.stats.battlesWon += 1;
    this._persist();
    this._notify();
  }

  setMuted(muted) {
    this.state.muted = Boolean(muted);
    this._persist();
    this._notify();
  }
}

  ns.storage = new StorageEngine();
})(window.UmaTCG = window.UmaTCG || {});
