/**
 * Vue Constructeur de Deck (Deckbuilder) :
 * - Deck de 20 cartes maximum (2 exemplaires max d'une même carte)
 * - Deck pré-construit par défaut pour jouer immédiatement
 * - Recherche rapide · Système 100 % Lancer de Pièce (Zéro Énergie)
 */

((ns) => {
  const { CARDS, CARD_BY_ID, TYPE_META, soundEngine, storage, createCardElement, openCardModal } = ns;

  class DeckView {
  constructor(container, { onToast, onGoBattle }) {
    this.container = container;
    this.onToast = onToast;
    this.onGoBattle = onGoBattle;
    this.typeFilter = 'Tous';
    this.searchQuery = '';
  }

  render() {
    this.container.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'view-pad';

    const deck = storage.getDeck();
    const deckCounts = storage.getDeckCounts();
    const validation = storage.validateDeck(deck);

    const umaCount = deck.filter((id) => CARD_BY_ID[id]?.type !== 'Support').length;
    const supCount = deck.length - umaCount;

    wrap.innerHTML = `
      <div class="section-head">
        <div>
          <h2 class="section-title">Constructeur de Deck</h2>
          <p class="section-sub">20 cartes · 2 exemplaires max par carte</p>
        </div>
        <button class="btn btn-primary btn-sm" id="deck-go-battle" ${validation.valid ? '' : 'disabled'}>
          ⚔️ Combattre
        </button>
      </div>
    `;

    const summary = document.createElement('div');
    summary.className = 'deck-summary-box';

    summary.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <div style="font-size:13.5px;font-weight:900;">
          Écurie Active : <span style="color:${deck.length === 20 ? 'var(--turf-600)' : '#d97706'}">${deck.length} / 20</span>
        </div>
        <div style="font-size:11px;font-weight:700;color:var(--ink-600);">
          🏃 ${umaCount} Uma · 🎓 ${supCount} Support
        </div>
      </div>
      <div style="margin-top:6px;font-size:11px;font-weight:700;color:#92400e;background:#fef3c7;display:inline-block;padding:2px 8px;border-radius:99px;">
        🪙 Système 100 % Lancer de Pièce · Aucune Énergie requise
      </div>
      <div style="margin-top:6px;font-size:11.5px;font-weight:800;color:${validation.valid ? 'var(--turf-600)' : '#dc2626'};">
        ${validation.valid ? '✅ ' : '⚠️ '}${validation.reason}
      </div>
    `;

    const strip = document.createElement('div');
    strip.className = 'deck-strip';
    const uniqueDeckIds = Object.keys(deckCounts);
    if (uniqueDeckIds.length === 0) {
      strip.innerHTML = `<span style="font-size:11px;color:#94a3b8;">Aucune carte dans le deck.</span>`;
    } else {
      uniqueDeckIds.forEach((id) => {
        const c = CARD_BY_ID[id];
        if (!c) return;
        const m = TYPE_META[c.type] || TYPE_META.Vitesse;
        const chip = document.createElement('button');
        chip.className = 'deck-chip';
        chip.title = 'Cliquer pour retirer 1 exemplaire';
        chip.innerHTML = `<span>${m.icon}</span><span>${c.name}</span><strong>×${deckCounts[id]}</strong>`;
        chip.addEventListener('click', () => {
          soundEngine.playSoftPop();
          storage.removeCardFromDeck(id);
          this.render();
        });
        strip.appendChild(chip);
      });
    }
    summary.appendChild(strip);

    const tools = document.createElement('div');
    tools.style.display = 'flex';
    tools.style.gap = '6px';
    tools.style.marginTop = '10px';
    tools.style.flexWrap = 'wrap';
    tools.innerHTML = `
      <button class="btn btn-ghost btn-sm" id="btn-starter-deck">⭐ Deck Départ</button>
      <button class="btn btn-ghost btn-sm" id="btn-autofill-deck">🪄 Auto-compléter</button>
      <button class="btn btn-ghost btn-sm" id="btn-clear-deck">🗑️ Vider</button>
    `;
    summary.appendChild(tools);

    const layout = document.createElement('div');
    layout.className = 'deckbuilder-layout';

    const sidebarCol = document.createElement('div');
    sidebarCol.className = 'deck-sidebar-col';
    sidebarCol.appendChild(summary);

    const catalogCol = document.createElement('div');
    catalogCol.className = 'deck-catalog-col';

    // Recherche rapide
    const searchRow = document.createElement('div');
    searchRow.className = 'search-bar-row';
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'search-input';
    searchInput.placeholder = '🔍 Filtrer vos cartes possédées...';
    searchInput.value = this.searchQuery;
    searchInput.addEventListener('input', (e) => {
      this.searchQuery = e.target.value;
      this._renderOwnedGrid(grid, deck, deckCounts);
    });
    searchRow.appendChild(searchInput);
    catalogCol.appendChild(searchRow);

    // Filtres Type
    const pills = document.createElement('div');
    pills.className = 'pill-row';
    ['Tous', 'Vitesse', 'Endurance', 'Puissance', 'Cran', 'Intelligence', 'Support'].forEach((t) => {
      const btn = document.createElement('button');
      btn.className = `filter-pill ${this.typeFilter === t ? 'active' : ''}`;
      btn.textContent = TYPE_META[t] ? `${TYPE_META[t].icon} ${t}` : '✨ Tous';
      btn.addEventListener('click', () => {
        soundEngine.playSoftPop();
        this.typeFilter = t;
        this.render();
      });
      pills.appendChild(btn);
    });
    catalogCol.appendChild(pills);

    const grid = document.createElement('div');
    grid.className = 'collection-grid';
    this._renderOwnedGrid(grid, deck, deckCounts);

    catalogCol.appendChild(grid);

    layout.appendChild(sidebarCol);
    layout.appendChild(catalogCol);
    wrap.appendChild(layout);
    this.container.appendChild(wrap);

    wrap.querySelector('#deck-go-battle')?.addEventListener('click', () => {
      soundEngine.playClick();
      this.onGoBattle();
    });
    wrap.querySelector('#btn-starter-deck')?.addEventListener('click', () => {
      soundEngine.playClick();
      storage.resetStarterDeck();
      this.onToast('Deck de départ Tracen restauré !');
      this.render();
    });
    wrap.querySelector('#btn-autofill-deck')?.addEventListener('click', () => {
      soundEngine.playClick();
      storage.autoFillDeck();
      this.onToast('Deck complété automatiquement !');
      this.render();
    });
    wrap.querySelector('#btn-clear-deck')?.addEventListener('click', () => {
      soundEngine.playSoftPop();
      storage.clearDeck();
      this.render();
    });
  }

  _renderOwnedGrid(grid, deck, deckCounts) {
    grid.innerHTML = '';
    const q = this.searchQuery.trim().toLowerCase();

    const ownedCards = CARDS.filter((c) => {
      const owned = storage.getOwnedCount(c.id);
      const okType = this.typeFilter === 'Tous' || c.type === this.typeFilter;
      const okQuery = !q || c.name.toLowerCase().includes(q) || (c.code && c.code.includes(q));
      return owned > 0 && okType && okQuery;
    });

    ownedCards.forEach((card) => {
      const owned = storage.getOwnedCount(card.id);
      const inDeck = deckCounts[card.id] || 0;
      const maxAllowed = Math.min(2, owned);

      const item = document.createElement('div');
      item.className = 'deck-builder-item';

      const cardNode = createCardElement(card, {
        size: 'sm',
        tilt: false,
        onClick: () => openCardModal(card, owned),
      });

      const controls = document.createElement('div');
      controls.className = 'deck-controls';

      const minusBtn = document.createElement('button');
      minusBtn.className = 'deck-ctrl-btn';
      minusBtn.textContent = '−';
      minusBtn.disabled = inDeck === 0;
      minusBtn.addEventListener('click', () => {
        soundEngine.playSoftPop();
        storage.removeCardFromDeck(card.id);
        this.render();
      });

      const countLabel = document.createElement('span');
      countLabel.style.fontSize = '11px';
      countLabel.style.fontWeight = '800';
      countLabel.textContent = `${inDeck}/${maxAllowed}`;

      const plusBtn = document.createElement('button');
      plusBtn.className = 'deck-ctrl-btn add';
      plusBtn.textContent = '+';
      plusBtn.disabled = inDeck >= maxAllowed || deck.length >= 20;
      plusBtn.addEventListener('click', () => {
        const res = storage.addCardToDeck(card.id);
        if (!res.ok) {
          this.onToast(res.reason);
        } else {
          soundEngine.playClick();
          this.render();
        }
      });

      controls.appendChild(minusBtn);
      controls.appendChild(countLabel);
      controls.appendChild(plusBtn);

      item.appendChild(cardNode);
      item.appendChild(controls);
      grid.appendChild(item);
    });
  }
}

  Object.assign(ns, { DeckView });
})(window.UmaTCG = window.UmaTCG || {});
