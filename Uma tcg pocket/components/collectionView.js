/**
 * Vue Collection (Album / Classeur) — 534 cartes :
 * - Recherche par nom ou #numéro
 * - Filtres par Type, Rareté et "Possédées uniquement"
 * - Affichage progressif par tranches de 60 cartes pour une fluidité optimale
 */

import { CARDS, RARITY_META, TYPE_META } from '../data/cards.js';
import { soundEngine } from '../engine/audio.js';
import { storage } from '../engine/storage.js';
import { createCardElement, openCardModal } from './cardRenderer.js';

const PAGE_SIZE = 60;

export class CollectionView {
  constructor(container) {
    this.container = container;
    this.typeFilter = 'Tous';
    this.rarityFilter = 'Toutes';
    this.onlyOwned = false;
    this.searchQuery = '';
    this.visibleLimit = PAGE_SIZE;
  }

  render() {
    this.container.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'view-pad';

    const unique = storage.getUniqueOwnedCount();
    const total = storage.getTotalCardsOwned();
    const pct = Math.round((unique / CARDS.length) * 100);

    wrap.innerHTML = `
      <div class="section-head">
        <div>
          <h2 class="section-title">Album Tracen Academy</h2>
          <p class="section-sub">${total} cartes en inventaire · ${CARDS.length} au total</p>
        </div>
      </div>
      <div class="progress-card">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;font-weight:800;">
          <span>Progression de l'extension</span>
          <span style="color:var(--turf-600);">${unique} / ${CARDS.length} (${pct}%)</span>
        </div>
        <div class="progress-bar-track">
          <div class="progress-bar-fill" style="width:${pct}%"></div>
        </div>
      </div>
    `;

    // Barre de recherche + filtre Possédées
    const searchRow = document.createElement('div');
    searchRow.className = 'search-bar-row';

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'search-input';
    searchInput.placeholder = '🔍 Nom ou #code (ex: Suzuka, 30001)...';
    searchInput.value = this.searchQuery;
    searchInput.addEventListener('input', (e) => {
      this.searchQuery = e.target.value;
      this.visibleLimit = PAGE_SIZE;
      this._renderGridOnly(gridWrap);
    });

    const ownedToggle = document.createElement('button');
    ownedToggle.className = `filter-pill ${this.onlyOwned ? 'active' : ''}`;
    ownedToggle.textContent = '✓ Possédées';
    ownedToggle.addEventListener('click', () => {
      soundEngine.playSoftPop();
      this.onlyOwned = !this.onlyOwned;
      this.visibleLimit = PAGE_SIZE;
      this.render();
    });

    searchRow.appendChild(searchInput);
    searchRow.appendChild(ownedToggle);
    wrap.appendChild(searchRow);

    // Filtres Type
    const typePills = document.createElement('div');
    typePills.className = 'pill-row';
    ['Tous', 'Vitesse', 'Endurance', 'Puissance', 'Cran', 'Intelligence', 'Support'].forEach((t) => {
      const btn = document.createElement('button');
      btn.className = `filter-pill ${this.typeFilter === t ? 'active' : ''}`;
      const meta = TYPE_META[t];
      btn.textContent = meta ? `${meta.icon} ${t}` : '✨ Tous';
      btn.addEventListener('click', () => {
        soundEngine.playSoftPop();
        this.typeFilter = t;
        this.visibleLimit = PAGE_SIZE;
        this.render();
      });
      typePills.appendChild(btn);
    });
    wrap.appendChild(typePills);

    // Filtres Rareté
    const rarityPills = document.createElement('div');
    rarityPills.className = 'pill-row';
    ['Toutes', 'Common', 'Rare', 'Super Rare', 'Illustration Rare'].forEach((r) => {
      const btn = document.createElement('button');
      btn.className = `filter-pill ${this.rarityFilter === r ? 'active' : ''}`;
      const meta = RARITY_META[r];
      btn.textContent = meta ? `${meta.symbol} ${meta.label.split(' ')[0]}` : 'Toutes raretés';
      btn.addEventListener('click', () => {
        soundEngine.playSoftPop();
        this.rarityFilter = r;
        this.visibleLimit = PAGE_SIZE;
        this.render();
      });
      rarityPills.appendChild(btn);
    });
    wrap.appendChild(rarityPills);

    const gridWrap = document.createElement('div');
    wrap.appendChild(gridWrap);
    this._renderGridOnly(gridWrap);

    this.container.appendChild(wrap);
  }

  _renderGridOnly(gridWrap) {
    gridWrap.innerHTML = '';
    const q = this.searchQuery.trim().toLowerCase();

    const filtered = CARDS.filter((c) => {
      const okType = this.typeFilter === 'Tous' || c.type === this.typeFilter;
      const okRarity = this.rarityFilter === 'Toutes' || c.rarity === this.rarityFilter;
      const owned = storage.getOwnedCount(c.id);
      const okOwned = !this.onlyOwned || owned > 0;
      const okQuery =
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.code && c.code.includes(q)) ||
        (c.tier && c.tier.toLowerCase().includes(q));
      return okType && okRarity && okOwned && okQuery;
    });

    const countInfo = document.createElement('div');
    countInfo.style.fontSize = '11px';
    countInfo.style.fontWeight = '700';
    countInfo.style.color = 'var(--ink-600)';
    countInfo.style.marginBottom = '8px';
    countInfo.textContent = `${filtered.length} carte(s) affichée(s)`;
    gridWrap.appendChild(countInfo);

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'progress-card';
      empty.style.textAlign = 'center';
      empty.style.fontSize = '12.5px';
      empty.style.color = '#64748b';
      empty.textContent = 'Aucune carte ne correspond à ces filtres.';
      gridWrap.appendChild(empty);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'collection-grid';

    const slice = filtered.slice(0, this.visibleLimit);
    slice.forEach((card) => {
      const owned = storage.getOwnedCount(card.id);
      const slot = document.createElement('div');
      slot.className = 'binder-slot';

      const node = createCardElement(card, {
        size: 'sm',
        unowned: owned === 0,
        tilt: owned > 0,
        onClick: owned > 0 ? () => openCardModal(card, owned) : null,
      });

      slot.appendChild(node);

      if (owned > 0) {
        const badge = document.createElement('span');
        badge.className = 'qty-badge';
        badge.textContent = `×${owned}`;
        slot.appendChild(badge);
      }

      grid.appendChild(slot);
    });

    gridWrap.appendChild(grid);

    if (filtered.length > this.visibleLimit) {
      const moreWrap = document.createElement('div');
      moreWrap.style.textAlign = 'center';
      moreWrap.style.marginTop = '14px';
      const moreBtn = document.createElement('button');
      moreBtn.className = 'btn btn-ghost';
      moreBtn.textContent = `Afficher +${Math.min(PAGE_SIZE, filtered.length - this.visibleLimit)} cartes (${filtered.length - this.visibleLimit} restantes)`;
      moreBtn.addEventListener('click', () => {
        soundEngine.playSoftPop();
        this.visibleLimit += PAGE_SIZE;
        this._renderGridOnly(gridWrap);
      });
      moreWrap.appendChild(moreBtn);
      gridWrap.appendChild(moreWrap);
    }
  }
}
