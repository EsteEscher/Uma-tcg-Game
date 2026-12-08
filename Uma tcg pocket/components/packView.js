/**
 * Vue Boosters (Pack Opening) :
 * - Sélection parmi 3 boosters thématiques avec taux de drop réalistes
 * - Interaction tactile / souris : glisser (swipe/drag) ou cliquer pour déchirer le haut du booster
 * - Pile de 5 cartes avec parallaxe 3D, shaders holographiques (★ / ★★) et sauvegarde auto localStorage
 */

import { PACKS, rollBoosterPack } from '../data/packs.js';
import { soundEngine } from '../engine/audio.js';
import { storage } from '../engine/storage.js';
import { createCardElement, openCardModal } from './cardRenderer.js';

export class PackView {
  constructor(container, { onToast, onCollectionChange }) {
    this.container = container;
    this.onToast = onToast;
    this.onCollectionChange = onCollectionChange;

    this.stage = 'select'; // 'select' | 'tear' | 'reveal' | 'summary'
    this.selectedPack = PACKS[0];
    this.pulledCards = [];
    this.newCardIds = [];
    this.revealIndex = 0;
  }

  render() {
    this.container.innerHTML = '';
    if (this.stage === 'select') this._renderSelect();
    else if (this.stage === 'tear') this._renderTear();
    else if (this.stage === 'reveal') this._renderReveal();
    else if (this.stage === 'summary') this._renderSummary();
  }

  _renderSelect() {
    const wrap = document.createElement('div');
    wrap.className = 'view-pad';

    const stats = storage.getState().stats;
    wrap.innerHTML = `
      <div class="section-head">
        <div>
          <h2 class="section-title">Boutique de Boosters</h2>
          <p class="section-sub">5 cartes par booster · Sauvegarde automatique</p>
        </div>
        <span class="stat-pill">🎁 ${stats.packsOpened} ouverts</span>
      </div>
    `;

    const list = document.createElement('div');
    list.className = 'pack-list';

    PACKS.forEach((pack) => {
      const card = document.createElement('div');
      card.className = 'pack-choice-card';
      card.innerHTML = `
        <div class="pack-mini-foil" style="background:${pack.coverGradient}">
          <div class="pack-mini-emblem">${pack.emblem}</div>
          <div class="pack-mini-tag">5 CARTES</div>
        </div>
        <div class="pack-choice-info">
          <div class="pack-choice-head">
            <h3 class="pack-choice-name">${pack.name}</h3>
            <span class="pack-badge">${pack.badge}</span>
          </div>
          <p class="pack-choice-desc">${pack.description}</p>
          <span class="pack-rates">${pack.ratesLabel}</span>
        </div>
      `;

      card.addEventListener('click', () => {
        soundEngine.playClick();
        this.selectedPack = pack;
        this.stage = 'tear';
        this.render();
      });

      list.appendChild(card);
    });

    wrap.appendChild(list);

    const tip = document.createElement('div');
    tip.className = 'progress-card';
    tip.style.marginTop = '14px';
    tip.innerHTML = `
      <div style="font-size:12px;font-weight:800;margin-bottom:4px;">✨ Astuce Collectionneur</div>
      <div style="font-size:11.5px;color:#475569;line-height:1.4;">
        Les cartes <strong>★ Super Rare</strong> et <strong>★★ Illustration Rare (EX)</strong> possèdent un revêtement holographique 3D. Les cartes <strong>EX</strong> rapportent 2 Points en duel si elles sont mises K.O. !
      </div>
    `;
    wrap.appendChild(tip);

    this.container.appendChild(wrap);
  }

  _renderTear() {
    const pack = this.selectedPack;
    const stageEl = document.createElement('div');
    stageEl.className = 'pack-stage';

    const backBtn = document.createElement('button');
    backBtn.className = 'btn btn-ghost btn-sm';
    backBtn.style.alignSelf = 'flex-start';
    backBtn.textContent = '← Autres boosters';
    backBtn.addEventListener('click', () => {
      soundEngine.playClick();
      this.stage = 'select';
      this.render();
    });

    const hint = document.createElement('div');
    hint.className = 'pack-hint';
    hint.innerHTML = '✂️ Glissez sur le haut du booster (ou cliquez) pour déchirer !';

    const wrapper = document.createElement('div');
    wrapper.className = 'booster-wrapper';

    const topCap = document.createElement('div');
    topCap.className = 'booster-top-cap';
    topCap.style.background = pack.coverGradient;
    topCap.innerHTML = `
      <div class="booster-tear-track">
        <div class="booster-tear-fill" id="tear-fill"></div>
        <span style="position:relative;z-index:2;">GLISSER POUR DÉCHIRER ➔</span>
      </div>
    `;

    const body = document.createElement('div');
    body.className = 'booster-body';
    body.style.background = pack.coverGradient;
    body.innerHTML = `
      <div style="font-size:48px;margin-bottom:8px;filter:drop-shadow(0 6px 12px rgba(0,0,0,0.3));">${pack.emblem}</div>
      <div style="font-size:16px;font-weight:900;text-shadow:0 2px 8px rgba(0,0,0,0.35);">${pack.name}</div>
      <div style="font-size:11px;font-weight:700;opacity:0.92;margin-top:4px;">${pack.subtitle}</div>
      <div style="margin-top:14px;font-size:10px;font-weight:800;background:rgba(255,255,255,0.22);padding:4px 10px;border-radius:99px;">
        UMA MUSUME TCG POCKET
      </div>
    `;

    wrapper.appendChild(topCap);
    wrapper.appendChild(body);

    const quickOpenBtn = document.createElement('button');
    quickOpenBtn.className = 'btn btn-gold';
    quickOpenBtn.textContent = '⚡ Déchirer rapidement';

    const fillEl = topCap.querySelector('#tear-fill');
    let isDragging = false;
    let startX = 0;
    let opened = false;
    let lastTick = 0;

    const completeOpen = () => {
      if (opened) return;
      opened = true;
      fillEl.style.width = '100%';
      topCap.classList.add('torn');
      body.classList.add('bursting');
      soundEngine.playPackBurst();

      // Tirer 5 cartes et sauvegarder immédiatement dans localStorage
      this.pulledCards = rollBoosterPack(pack.id);
      this.newCardIds = storage.addBoosterCards(this.pulledCards);
      this.revealIndex = 0;
      this.onCollectionChange();

      setTimeout(() => {
        this.stage = 'reveal';
        this.render();
        soundEngine.playCardReveal(this.pulledCards[0].rarity);
      }, 460);
    };

    topCap.addEventListener('pointerdown', (e) => {
      if (opened) return;
      isDragging = true;
      startX = e.clientX;
      topCap.setPointerCapture(e.pointerId);
    });

    topCap.addEventListener('pointermove', (e) => {
      if (!isDragging || opened) return;
      const dx = Math.max(0, e.clientX - startX);
      const pct = Math.min(100, (dx / 150) * 100);
      fillEl.style.width = `${pct}%`;

      const now = performance.now();
      if (now - lastTick > 70 && pct > 10) {
        soundEngine.playTearTick(pct / 100);
        lastTick = now;
      }

      if (pct >= 88) {
        isDragging = false;
        completeOpen();
      }
    });

    topCap.addEventListener('pointerup', (e) => {
      if (!isDragging || opened) return;
      isDragging = false;
      const dx = Math.abs(e.clientX - startX);
      // Un clic simple déchire aussi le booster pour une accessibilité parfaite
      if (dx < 10) {
        completeOpen();
      } else {
        fillEl.style.width = '0%';
      }
    });

    quickOpenBtn.addEventListener('click', completeOpen);

    stageEl.appendChild(backBtn);
    stageEl.appendChild(hint);
    stageEl.appendChild(wrapper);
    stageEl.appendChild(quickOpenBtn);
    this.container.appendChild(stageEl);
  }

  _renderReveal() {
    const stageEl = document.createElement('div');
    stageEl.className = 'pack-stage';

    const currentCard = this.pulledCards[this.revealIndex];
    const isNew = this.newCardIds.includes(currentCard.id);

    const topInfo = document.createElement('div');
    topInfo.className = 'pack-hint';
    topInfo.innerHTML = `Carte <strong>${this.revealIndex + 1} / 5</strong> · Survolez pour l'effet 3D, cliquez pour la suivante`;

    const stackArea = document.createElement('div');
    stackArea.className = 'reveal-stack-area';

    const stack = document.createElement('div');
    stack.className = 'reveal-stack';

    // Afficher de l'arrière vers l'avant pour l'empilement
    for (let i = this.pulledCards.length - 1; i >= this.revealIndex; i--) {
      const card = this.pulledCards[i];
      const offset = i - this.revealIndex;
      const slot = document.createElement('div');
      slot.className = 'reveal-card-slot';
      slot.style.zIndex = String(10 - offset);
      slot.style.transform = `translateY(${offset * 5}px) scale(${1 - offset * 0.035})`;

      const cardNode = createCardElement(card, {
        size: 'lg',
        tilt: offset === 0,
      });
      slot.appendChild(cardNode);

      if (offset === 0 && isNew) {
        const badge = document.createElement('div');
        badge.className = 'reveal-new-badge';
        badge.textContent = '✨ NOUVEAU !';
        slot.appendChild(badge);
      }

      if (offset === 0) {
        slot.addEventListener('click', () => {
          slot.classList.add('dismissed');
          setTimeout(() => {
            if (this.revealIndex < this.pulledCards.length - 1) {
              this.revealIndex += 1;
              this.render();
              soundEngine.playCardReveal(this.pulledCards[this.revealIndex].rarity);
            } else {
              this.stage = 'summary';
              this.render();
              soundEngine.playSoftPop();
            }
          }, 260);
        });
      }

      stack.appendChild(slot);
    }

    const dots = document.createElement('div');
    dots.className = 'reveal-dots';
    this.pulledCards.forEach((_, idx) => {
      const d = document.createElement('span');
      d.className = `reveal-dot ${idx === this.revealIndex ? 'active' : idx < this.revealIndex ? 'done' : ''}`;
      dots.appendChild(d);
    });

    const nextBtn = document.createElement('button');
    nextBtn.className = 'btn btn-primary';
    nextBtn.textContent =
      this.revealIndex < 4 ? 'Carte suivante ➔' : 'Voir le récapitulatif ✨';
    nextBtn.addEventListener('click', () => {
      const topSlot = stack.lastElementChild;
      if (topSlot) topSlot.click();
    });

    stackArea.appendChild(stack);
    stackArea.appendChild(dots);
    stackArea.appendChild(nextBtn);

    stageEl.appendChild(topInfo);
    stageEl.appendChild(stackArea);
    this.container.appendChild(stageEl);
  }

  _renderSummary() {
    const wrap = document.createElement('div');
    wrap.className = 'view-pad';

    wrap.innerHTML = `
      <div class="section-head">
        <div>
          <h2 class="section-title">Cartes obtenues !</h2>
          <p class="section-sub">${this.selectedPack.name} · Ajoutées à votre collection</p>
        </div>
      </div>
    `;

    const grid = document.createElement('div');
    grid.className = 'pack-summary-grid';

    this.pulledCards.forEach((card) => {
      const cell = document.createElement('div');
      cell.className = 'binder-slot';

      const node = createCardElement(card, {
        size: 'sm',
        tilt: true,
        onClick: () => openCardModal(card, storage.getOwnedCount(card.id)),
      });
      cell.appendChild(node);

      if (this.newCardIds.includes(card.id)) {
        const badge = document.createElement('span');
        badge.className = 'qty-badge';
        badge.style.background = '#e11d48';
        badge.textContent = 'NEW';
        cell.appendChild(badge);
      }

      grid.appendChild(cell);
    });

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '10px';
    actions.style.marginTop = '18px';

    const againBtn = document.createElement('button');
    againBtn.className = 'btn btn-primary';
    againBtn.style.flex = '1';
    againBtn.textContent = '🎁 Ouvrir un autre';
    againBtn.addEventListener('click', () => {
      soundEngine.playClick();
      this.stage = 'tear';
      this.render();
    });

    const backBtn = document.createElement('button');
    backBtn.className = 'btn btn-ghost';
    backBtn.textContent = 'Changer de pack';
    backBtn.addEventListener('click', () => {
      soundEngine.playClick();
      this.stage = 'select';
      this.render();
    });

    actions.appendChild(againBtn);
    actions.appendChild(backBtn);

    wrap.appendChild(grid);
    wrap.appendChild(actions);
    this.container.appendChild(wrap);
  }
}
