/**
 * Vue Constructeur de Deck Avancé (Deckbuilder) :
 * - Multi-decks sauvegardés (jusqu'à 6 decks nommés + icônes, synchronisés en BDD SQLite)
 * - Liste visuelle avec portraits de personnages, statistiques en direct & répartition par type
 * - Filtres Type + Rareté, Tri intelligent (Rareté, PV, Dégâts, Nom, Dans le deck)
 * - Recherche par nom, #code, nom d'attaque ou Talent
 * - Ajout rapide au clic + Auto-complétion équilibrée (ou orientée par Type)
 */

((ns) => {
  const { CARDS, CARD_BY_ID, TYPE_META, RARITY_META, soundEngine, storage, createCardElement, openCardModal } = ns;

  const DECK_ICONS = ['🐴', '⚡', '❤️', '🔥', '🌟', '📘', '🏆', '👑'];
  const RARITY_RANK = { 'Illustration Rare': 4, 'Super Rare': 3, Rare: 2, Common: 1 };

  class DeckView {
    constructor(container, { onToast, onGoBattle }) {
      this.container = container;
      this.onToast = onToast;
      this.onGoBattle = onGoBattle;
      this.typeFilter = 'Tous';
      this.rarityFilter = 'Toutes';
      this.sortBy = 'rarity'; // 'rarity' | 'hp' | 'atk' | 'name' | 'indeck'
      this.searchQuery = '';
      this.showIconPicker = false;
    }

    render() {
      const prevScroll = this.container.scrollTop;
      this.container.innerHTML = '';

      const wrap = document.createElement('div');
      wrap.className = 'view-pad';

      const decks = storage.getDecks();
      const activeDeck = storage.getActiveDeck();
      const deck = storage.getDeck();
      const deckCounts = storage.getDeckCounts();
      const validation = storage.validateDeck(deck);

      // En-tête
      const head = document.createElement('div');
      head.className = 'section-head';
      head.innerHTML = `
        <div>
          <h2 class="section-title">Constructeur de Deck</h2>
          <p class="section-sub">20 cartes · 2 exemplaires max · ${decks.length}/6 decks sauvegardés</p>
        </div>
        <button class="btn btn-primary btn-sm" id="deck-go-battle" ${validation.valid ? '' : 'disabled'}>
          ⚔️ Combattre
        </button>
      `;
      wrap.appendChild(head);

      // Barre Multi-Decks
      const deckSlotsBar = document.createElement('div');
      deckSlotsBar.className = 'deck-slots-bar';

      decks.forEach((d) => {
        const isCurrent = d.id === activeDeck.id;
        const isOk = storage.validateDeck(d.cards).valid;
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = `deck-slot-pill ${isCurrent ? 'active' : ''}`;
        tab.innerHTML = `
          <span class="deck-slot-ico">${d.icon || '🐴'}</span>
          <span class="deck-slot-name">${d.name}</span>
          <span class="deck-slot-count ${isOk ? 'is-valid' : ''}">${d.cards.length}/20</span>
        `;
        tab.addEventListener('click', () => {
          if (d.id !== activeDeck.id) {
            soundEngine.playClick();
            storage.selectDeck(d.id);
            this.showIconPicker = false;
            this.render();
          }
        });
        deckSlotsBar.appendChild(tab);
      });

      if (decks.length < 6) {
        const newBtn = document.createElement('button');
        newBtn.type = 'button';
        newBtn.className = 'deck-slot-pill is-new';
        newBtn.textContent = '+ Nouveau deck';
        newBtn.addEventListener('click', () => {
          soundEngine.playClick();
          const nextIcon = DECK_ICONS[decks.length % DECK_ICONS.length];
          const res = storage.createDeck(`Écurie #${decks.length + 1}`, nextIcon, []);
          if (!res.ok) this.onToast(res.reason);
          else {
            this.onToast(`Nouveau deck "${res.deck.name}" créé !`);
            this.render();
          }
        });
        deckSlotsBar.appendChild(newBtn);
      }
      wrap.appendChild(deckSlotsBar);

      // Statistiques & Analytique du deck actif
      const cardsInDeck = deck.map((id) => CARD_BY_ID[id]).filter(Boolean);
      const umaCards = cardsInDeck.filter((c) => c.type !== 'Support');
      const supCount = cardsInDeck.length - umaCards.length;
      const exCount = umaCards.filter((c) => RARITY_META[c.rarity]?.isEx).length;
      const avgHp = umaCards.length
        ? Math.round(umaCards.reduce((s, c) => s + (c.hp || 0), 0) / umaCards.length)
        : 0;
      const avgAtk = umaCards.length
        ? Math.round(
            umaCards.reduce((s, c) => s + (c.attacks?.[1]?.baseDamage || c.attacks?.[0]?.baseDamage || 0), 0) /
              umaCards.length
          )
        : 0;

      const typeCounts = {};
      cardsInDeck.forEach((c) => {
        typeCounts[c.type] = (typeCounts[c.type] || 0) + 1;
      });

      const typeBarHtml =
        cardsInDeck.length > 0
          ? Object.entries(typeCounts)
              .sort((a, b) => b[1] - a[1])
              .map(([t, cnt]) => {
                const pct = Math.max(4, Math.round((cnt / cardsInDeck.length) * 100));
                const meta = TYPE_META[t] || TYPE_META.Vitesse;
                return `<div class="deck-type-seg" style="width:${pct}%;background:${meta.color};" title="${t} : ${cnt} carte(s)"></div>`;
              })
              .join('')
          : `<div class="deck-type-seg" style="width:100%;background:#e2e8f0;"></div>`;

      const typeLegendHtml = Object.entries(typeCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([t, cnt]) => {
          const meta = TYPE_META[t] || TYPE_META.Vitesse;
          return `<span class="deck-type-tag" style="background:${meta.softBg};color:${meta.color};">${meta.icon} ${cnt}</span>`;
        })
        .join('');

      // Panneau latéral du deck actif
      const summary = document.createElement('div');
      summary.className = 'deck-summary-box';

      const pctFill = Math.round((deck.length / 20) * 100);
      summary.innerHTML = `
        <div class="deck-editor-head">
          <button type="button" class="deck-icon-btn" id="btn-deck-icon" title="Changer l'icône">${activeDeck.icon || '🐴'}</button>
          <input type="text" class="deck-name-input" id="input-deck-name" value="${activeDeck.name.replace(/"/g, '&quot;')}" maxlength="28" aria-label="Nom du deck" />
          <button type="button" class="icon-btn deck-mini-act" id="btn-dup-deck" title="Dupliquer ce deck">📋</button>
          <button type="button" class="icon-btn deck-mini-act" id="btn-del-deck" title="Supprimer ce deck" ${decks.length <= 1 ? 'disabled' : ''}>🗑️</button>
        </div>

        ${
          this.showIconPicker
            ? `<div class="deck-icon-picker">
                 ${DECK_ICONS.map(
                   (ico) =>
                     `<button type="button" class="deck-ico-opt ${ico === activeDeck.icon ? 'active' : ''}" data-ico="${ico}">${ico}</button>`
                 ).join('')}
               </div>`
            : ''
        }

        <div class="deck-meter-row">
          <span style="font-size:12.5px;font-weight:900;">
            Cartes : <span style="color:${deck.length === 20 ? 'var(--turf-600)' : '#d97706'}">${deck.length} / 20</span>
          </span>
          <span style="font-size:11px;font-weight:800;color:${validation.valid ? 'var(--turf-600)' : '#dc2626'};">
            ${validation.valid ? '✅ Prêt !' : '⚠️ Incomplet'}
          </span>
        </div>
        <div class="deck-progress-track">
          <div class="deck-progress-fill ${deck.length === 20 ? 'is-full' : ''}" style="width:${pctFill}%"></div>
        </div>

        <div class="deck-analytics-grid">
          <div class="deck-stat-chip">🏃 <strong>${umaCards.length}</strong> Uma</div>
          <div class="deck-stat-chip">🎓 <strong>${supCount}</strong> Sup</div>
          <div class="deck-stat-chip">❤️ <strong>${avgHp}</strong> PV</div>
          <div class="deck-stat-chip">⚔️ <strong>${avgAtk}</strong> Atq</div>
          ${exCount > 0 ? `<div class="deck-stat-chip is-ex">✨ <strong>${exCount}</strong> EX</div>` : ''}
        </div>

        <div class="deck-type-bar">${typeBarHtml}</div>
        ${typeLegendHtml ? `<div class="deck-type-legend">${typeLegendHtml}</div>` : ''}
      `;

      // Liste visuelle des cartes dans le deck
      const listEl = document.createElement('div');
      listEl.className = 'deck-visual-list';

      const uniqueDeckIds = Object.keys(deckCounts).sort((a, b) => {
        const ca = CARD_BY_ID[a];
        const cb = CARD_BY_ID[b];
        if (!ca || !cb) return 0;
        if (ca.type === 'Support' && cb.type !== 'Support') return 1;
        if (ca.type !== 'Support' && cb.type === 'Support') return -1;
        return (RARITY_RANK[cb.rarity] || 0) - (RARITY_RANK[ca.rarity] || 0) || (cb.hp || 0) - (ca.hp || 0);
      });

      if (uniqueDeckIds.length === 0) {
        listEl.innerHTML = `
          <div class="deck-empty-hint">
            Cliquez sur une carte à droite ou utilisez <strong>🪄 Auto-compléter</strong> pour remplir votre écurie !
          </div>
        `;
      } else {
        uniqueDeckIds.forEach((id) => {
          const c = CARD_BY_ID[id];
          if (!c) return;
          const m = TYPE_META[c.type] || TYPE_META.Vitesse;
          const rMeta = RARITY_META[c.rarity] || RARITY_META.Common;
          const qty = deckCounts[id];
          const owned = storage.getOwnedCount(id);
          const maxAllowed = Math.min(2, owned);

          const row = document.createElement('div');
          row.className = 'deck-list-row';
          row.innerHTML = `
            <img class="deck-row-portrait" src="${c.portraitPath || c.thumbPath}" alt="${c.name}" loading="lazy" />
            <div class="deck-row-info">
              <div class="deck-row-title">
                <span>${m.icon}</span>
                <span class="deck-row-name">${c.name}</span>
                <span class="deck-row-tier">${c.tier}</span>
              </div>
              <div class="deck-row-sub">
                ${c.type === 'Support' ? 'Carte Trainer' : `${c.hp} PV · ${c.attacks?.[1]?.name || c.attacks?.[0]?.name || ''}`}
              </div>
            </div>
            <div class="deck-row-actions">
              <button type="button" class="deck-row-btn minus" title="Retirer 1">−</button>
              <span class="deck-row-qty">×${qty}</span>
              <button type="button" class="deck-row-btn plus" title="Ajouter 1" ${qty >= maxAllowed || deck.length >= 20 ? 'disabled' : ''}>+</button>
            </div>
          `;

          row.querySelector('.deck-row-info').addEventListener('click', () => {
            openCardModal(c, owned);
          });
          row.querySelector('.deck-row-portrait').addEventListener('click', () => {
            openCardModal(c, owned);
          });
          row.querySelector('.minus').addEventListener('click', (e) => {
            e.stopPropagation();
            soundEngine.playSoftPop();
            storage.removeCardFromDeck(id);
            this.render();
          });
          row.querySelector('.plus').addEventListener('click', (e) => {
            e.stopPropagation();
            const res = storage.addCardToDeck(id);
            if (!res.ok) this.onToast(res.reason);
            else {
              soundEngine.playClick();
              this.render();
            }
          });

          listEl.appendChild(row);
        });
      }
      summary.appendChild(listEl);

      // Outils intelligents
      const tools = document.createElement('div');
      tools.className = 'deck-tools-row';
      const hasTypeFocus = this.typeFilter !== 'Tous' && this.typeFilter !== 'Support';
      tools.innerHTML = `
        <button class="btn btn-primary btn-sm" id="btn-autofill-deck" style="flex:1;">
          🪄 ${hasTypeFocus ? `Auto ${this.typeFilter}` : 'Auto-compléter'}
        </button>
        <button class="btn btn-ghost btn-sm" id="btn-starter-deck">⭐ Départ</button>
        <button class="btn btn-ghost btn-sm" id="btn-clear-deck">🧹 Vider</button>
      `;
      summary.appendChild(tools);

      // Layout 2 colonnes (Sidebar Deck + Catalogue Possédé)
      const layout = document.createElement('div');
      layout.className = 'deckbuilder-layout';

      const sidebarCol = document.createElement('div');
      sidebarCol.className = 'deck-sidebar-col';
      sidebarCol.appendChild(summary);

      const catalogCol = document.createElement('div');
      catalogCol.className = 'deck-catalog-col';

      // Recherche + Tri
      const searchRow = document.createElement('div');
      searchRow.className = 'search-bar-row';

      const searchInput = document.createElement('input');
      searchInput.type = 'search';
      searchInput.className = 'search-input';
      searchInput.placeholder = '🔍 Nom, attaque, talent ou #code...';
      searchInput.value = this.searchQuery;
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        this._renderOwnedGrid(grid, deck, deckCounts, countBanner);
      });

      const sortSelect = document.createElement('select');
      sortSelect.className = 'deck-sort-select';
      sortSelect.innerHTML = `
        <option value="rarity" ${this.sortBy === 'rarity' ? 'selected' : ''}>★ Rareté ↓</option>
        <option value="hp" ${this.sortBy === 'hp' ? 'selected' : ''}>❤️ PV ↓</option>
        <option value="atk" ${this.sortBy === 'atk' ? 'selected' : ''}>⚔️ Dégâts ↓</option>
        <option value="indeck" ${this.sortBy === 'indeck' ? 'selected' : ''}>✓ Dans le deck</option>
        <option value="name" ${this.sortBy === 'name' ? 'selected' : ''}>🔤 Nom A→Z</option>
      `;
      sortSelect.addEventListener('change', (e) => {
        soundEngine.playSoftPop();
        this.sortBy = e.target.value;
        this._renderOwnedGrid(grid, deck, deckCounts, countBanner);
      });

      searchRow.appendChild(searchInput);
      searchRow.appendChild(sortSelect);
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

      // Filtres Rareté
      const rarityPills = document.createElement('div');
      rarityPills.className = 'pill-row';
      [
        { key: 'Toutes', label: 'Toutes raretés' },
        { key: 'Common', label: '♦ R' },
        { key: 'Rare', label: '♦♦ SR' },
        { key: 'Super Rare', label: '★ SSR' },
        { key: 'Illustration Rare', label: '★★ EX' },
      ].forEach((r) => {
        const btn = document.createElement('button');
        btn.className = `filter-pill ${this.rarityFilter === r.key ? 'active' : ''}`;
        btn.textContent = r.label;
        btn.addEventListener('click', () => {
          soundEngine.playSoftPop();
          this.rarityFilter = r.key;
          this._renderOwnedGrid(grid, deck, deckCounts, countBanner);
          rarityPills.querySelectorAll('.filter-pill').forEach((el) => el.classList.remove('active'));
          btn.classList.add('active');
        });
        rarityPills.appendChild(btn);
      });
      catalogCol.appendChild(rarityPills);

      const countBanner = document.createElement('div');
      countBanner.className = 'deck-catalog-hint';
      catalogCol.appendChild(countBanner);

      const grid = document.createElement('div');
      grid.className = 'collection-grid';
      this._renderOwnedGrid(grid, deck, deckCounts, countBanner);
      catalogCol.appendChild(grid);

      layout.appendChild(sidebarCol);
      layout.appendChild(catalogCol);
      wrap.appendChild(layout);
      this.container.appendChild(wrap);

      // Restaurer la position de scroll
      this.container.scrollTop = prevScroll;

      // Événements
      wrap.querySelector('#deck-go-battle')?.addEventListener('click', () => {
        soundEngine.playClick();
        this.onGoBattle();
      });

      wrap.querySelector('#btn-deck-icon')?.addEventListener('click', () => {
        soundEngine.playSoftPop();
        this.showIconPicker = !this.showIconPicker;
        this.render();
      });

      wrap.querySelectorAll('.deck-ico-opt').forEach((b) => {
        b.addEventListener('click', () => {
          soundEngine.playClick();
          storage.setDeckIcon(activeDeck.id, b.dataset.ico);
          this.showIconPicker = false;
          this.render();
        });
      });

      const nameInput = wrap.querySelector('#input-deck-name');
      nameInput?.addEventListener('change', () => {
        const ok = storage.renameDeck(activeDeck.id, nameInput.value);
        if (ok) {
          this.onToast(`Deck renommé : ${nameInput.value.trim()}`);
          this.render();
        } else {
          nameInput.value = activeDeck.name;
        }
      });

      wrap.querySelector('#btn-dup-deck')?.addEventListener('click', () => {
        soundEngine.playClick();
        const res = storage.duplicateDeck(activeDeck.id);
        if (!res.ok) this.onToast(res.reason);
        else {
          this.onToast(`Deck dupliqué : "${res.deck.name}"`);
          this.render();
        }
      });

      wrap.querySelector('#btn-del-deck')?.addEventListener('click', () => {
        soundEngine.playSoftPop();
        const res = storage.deleteDeck(activeDeck.id);
        if (!res.ok) this.onToast(res.reason);
        else {
          this.onToast('Deck supprimé.');
          this.render();
        }
      });

      wrap.querySelector('#btn-starter-deck')?.addEventListener('click', () => {
        soundEngine.playClick();
        storage.resetStarterDeck();
        this.onToast('Deck de départ Tracen restauré !');
        this.render();
      });

      wrap.querySelector('#btn-autofill-deck')?.addEventListener('click', () => {
        soundEngine.playClick();
        const pref = this.typeFilter !== 'Tous' && this.typeFilter !== 'Support' ? this.typeFilter : null;
        storage.autoFillDeck(pref);
        this.onToast(pref ? `Deck optimisé Type ${pref} !` : 'Deck complété de façon équilibrée !');
        this.render();
      });

      wrap.querySelector('#btn-clear-deck')?.addEventListener('click', () => {
        soundEngine.playSoftPop();
        storage.clearDeck();
        this.render();
      });
    }

    _renderOwnedGrid(grid, deck, deckCounts, countBanner) {
      grid.innerHTML = '';
      const q = this.searchQuery.trim().toLowerCase();

      const ownedCards = CARDS.filter((c) => {
        const owned = storage.getOwnedCount(c.id);
        if (owned <= 0) return false;
        const okType = this.typeFilter === 'Tous' || c.type === this.typeFilter;
        const okRarity = this.rarityFilter === 'Toutes' || c.rarity === this.rarityFilter;
        if (!okType || !okRarity) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          (c.code && c.code.includes(q)) ||
          (c.talent?.name && c.talent.name.toLowerCase().includes(q)) ||
          (c.attacks || []).some((a) => a.name.toLowerCase().includes(q))
        );
      });

      ownedCards.sort((a, b) => {
        if (this.sortBy === 'hp') return (b.hp || 0) - (a.hp || 0) || a.name.localeCompare(b.name);
        if (this.sortBy === 'atk') {
          const da = a.attacks?.[1]?.baseDamage || a.attacks?.[0]?.baseDamage || 0;
          const db = b.attacks?.[1]?.baseDamage || b.attacks?.[0]?.baseDamage || 0;
          return db - da || (b.hp || 0) - (a.hp || 0);
        }
        if (this.sortBy === 'name') return a.name.localeCompare(b.name);
        if (this.sortBy === 'indeck') {
          return (deckCounts[b.id] || 0) - (deckCounts[a.id] || 0) || (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0);
        }
        return (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0) || (b.hp || 0) - (a.hp || 0);
      });

      if (countBanner) {
        countBanner.innerHTML = `<span>${ownedCards.length} carte(s) disponible(s)</span><span>💡 Cliquez sur une carte pour l'ajouter · 🔍 pour inspecter</span>`;
      }

      if (ownedCards.length === 0) {
        grid.innerHTML = `<div class="progress-card" style="grid-column:1/-1;text-align:center;font-size:12px;color:#64748b;">Aucune carte possédée ne correspond à ces filtres.</div>`;
        return;
      }

      ownedCards.forEach((card) => {
        const owned = storage.getOwnedCount(card.id);
        const inDeck = deckCounts[card.id] || 0;
        const maxAllowed = Math.min(2, owned);
        const canAdd = inDeck < maxAllowed && deck.length < 20;

        const item = document.createElement('div');
        item.className = `deck-builder-item ${inDeck > 0 ? 'is-in-deck' : ''}`;

        const cardWrap = document.createElement('div');
        cardWrap.className = 'deck-card-click-zone';

        const cardNode = createCardElement(card, {
          size: 'sm',
          tilt: false,
          onClick: () => {
            if (canAdd) {
              const res = storage.addCardToDeck(card.id);
              if (res.ok) {
                soundEngine.playClick();
                this.render();
              }
            } else if (inDeck > 0) {
              soundEngine.playSoftPop();
              storage.removeCardFromDeck(card.id);
              this.render();
            } else {
              this.onToast('Deck complet (20/20).');
            }
          },
        });
        cardWrap.appendChild(cardNode);

        if (inDeck > 0) {
          const inBadge = document.createElement('span');
          inBadge.className = 'deck-in-badge';
          inBadge.textContent = `✓ ×${inDeck}`;
          cardWrap.appendChild(inBadge);
        }

        const inspectBtn = document.createElement('button');
        inspectBtn.type = 'button';
        inspectBtn.className = 'deck-inspect-fab';
        inspectBtn.title = 'Inspecter la carte';
        inspectBtn.textContent = '🔍';
        inspectBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openCardModal(card, owned);
        });
        cardWrap.appendChild(inspectBtn);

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
        countLabel.style.color = inDeck > 0 ? 'var(--turf-600)' : 'var(--ink-600)';
        countLabel.textContent = `${inDeck}/${maxAllowed}`;

        const plusBtn = document.createElement('button');
        plusBtn.className = 'deck-ctrl-btn add';
        plusBtn.textContent = '+';
        plusBtn.disabled = !canAdd;
        plusBtn.addEventListener('click', () => {
          const res = storage.addCardToDeck(card.id);
          if (!res.ok) this.onToast(res.reason);
          else {
            soundEngine.playClick();
            this.render();
          }
        });

        controls.appendChild(minusBtn);
        controls.appendChild(countLabel);
        controls.appendChild(plusBtn);

        item.appendChild(cardWrap);
        item.appendChild(controls);
        grid.appendChild(item);
      });
    }
  }

  Object.assign(ns, { DeckView });
})(window.UmaTCG = window.UmaTCG || {});
