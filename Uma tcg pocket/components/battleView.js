/**
 * Vue Combat Rapide (100 % Lancer de Pièce — Zéro Énergie)
 * - Terrain : 1 Poste Actif + 3 places de Banc par joueur
 * - Attaques, Support à pile/face et Retraites pilotés via `coinFlip.js`
 * - Historique clair des lancers de pièce et IA séquencée
 */

((ns) => {
  const {
    CARD_BY_ID,
    RARITY_META,
    RETREAT_RULES,
    RIVAL_DECKS,
    TYPE_META,
    soundEngine,
    BattleEngine,
    storage,
    formatAttackFlipBadge,
    formatAttackPowerLabel,
    openCardModal,
    launchCoinFlip,
  } = ns;

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  class BattleView {
  constructor(container, { onToast, onGoDeck, onGoPacks }) {
    this.container = container;
    this.onToast = onToast;
    this.onGoDeck = onGoDeck;
    this.onGoPacks = onGoPacks;

    this.engine = null;
    this.retreatMode = false;
    this.showLogHistory = false;
    this.busy = false;
    this.resultRecorded = false;
  }

  render() {
    this.container.innerHTML = '';
    if (!this.engine) {
      this._renderLobby();
    } else {
      this._renderArena();
    }
  }

  _renderLobby() {
    const wrap = document.createElement('div');
    wrap.className = 'view-pad';

    const deck = storage.getDeck();
    const validation = storage.validateDeck(deck);
    const stats = storage.getState().stats;

    wrap.innerHTML = `
      <div class="section-head">
        <div>
          <h2 class="section-title">Arène de Course TCG</h2>
          <p class="section-sub">100 % Lancer de Pièce · Premier à 3 Points</p>
        </div>
        <span class="stat-pill">🏆 ${stats.battlesWon} V / ${stats.battlesPlayed}</span>
      </div>

      <div class="progress-card" style="margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:13px;font-weight:800;">Votre Deck Actif</span>
          <span style="font-size:12px;font-weight:900;color:${validation.valid ? 'var(--turf-600)' : '#dc2626'}">
            ${deck.length}/20 cartes
          </span>
        </div>
        <div style="margin-top:6px;font-size:11px;font-weight:700;color:#92400e;background:#fef3c7;display:inline-block;padding:2px 8px;border-radius:99px;">
          🪙 Mode Destin : Aucune Énergie requise
        </div>
        ${
          !validation.valid
            ? `<div style="margin-top:8px;font-size:11.5px;color:#dc2626;font-weight:700;">⚠️ ${validation.reason}</div>
               <button class="btn btn-ghost btn-sm" id="lobby-fix-deck" style="margin-top:8px;">🛠️ Modifier mon Deck</button>`
            : ''
        }
      </div>
    `;

    const rivalsTitle = document.createElement('div');
    rivalsTitle.style.fontSize = '13px';
    rivalsTitle.style.fontWeight = '800';
    rivalsTitle.style.marginBottom = '8px';
    rivalsTitle.textContent = 'Choisissez votre adversaire IA :';
    wrap.appendChild(rivalsTitle);

    const list = document.createElement('div');
    list.className = 'pack-list rival-list';

    RIVAL_DECKS.forEach((rival, idx) => {
      const card = document.createElement('div');
      card.className = 'pack-choice-card';
      card.innerHTML = `
        <div style="width:54px;height:54px;border-radius:16px;background:linear-gradient(135deg,#f59e0b,#10b981);display:grid;place-items:center;font-size:26px;color:#fff;flex-shrink:0;">
          ${rival.avatar}
        </div>
        <div style="flex:1;">
          <div style="font-size:14px;font-weight:800;">${rival.name}</div>
          <div style="font-size:11.5px;color:#475569;margin-top:2px;">Spécialité : ${rival.subtitle}</div>
        </div>
        <button class="btn btn-primary btn-sm" ${validation.valid ? '' : 'disabled'}>Défier ➔</button>
      `;

      card.addEventListener('click', () => {
        if (!validation.valid) {
          this.onToast(validation.reason);
          return;
        }
        soundEngine.playClick();
        this._startNewMatch(idx);
      });
      list.appendChild(card);
    });

    wrap.appendChild(list);

    const rulesBox = document.createElement('div');
    rulesBox.className = 'progress-card';
    rulesBox.style.marginTop = '14px';
    rulesBox.innerHTML = `
      <div style="font-size:12px;font-weight:800;margin-bottom:4px;">🪙 Règles 100 % Lancer de Pièce</div>
      <ul style="margin:0;padding-left:16px;font-size:11.5px;color:#475569;line-height:1.45;">
        <li><strong>Zéro Énergie :</strong> Attaquez directement dès votre tour ! Chaque compétence lance 1 à 3 pièces (ou jusqu’à Pile).</li>
        <li><strong>Retraite au dé / pièce :</strong> 1 tentative par tour selon la difficulté (<em>Facile, Normale, Difficile</em>). En cas d’échec, vous pouvez toujours attaquer !</li>
        <li><strong>Victoire :</strong> 1 Point par K.O. normal, <strong>2 Points</strong> pour une carte <strong>EX (★★)</strong>. Premier à 3 Points !</li>
      </ul>
    `;
    wrap.appendChild(rulesBox);

    this.container.appendChild(wrap);

    wrap.querySelector('#lobby-fix-deck')?.addEventListener('click', () => {
      soundEngine.playClick();
      this.onGoDeck();
    });
  }

  _startNewMatch(rivalIdx) {
    this.engine = new BattleEngine(storage.getDeck(), rivalIdx);
    this.retreatMode = false;
    this.showLogHistory = false;
    this.busy = false;
    this.resultRecorded = false;
    this.render();
  }

  _renderArena() {
    const eng = this.engine;
    const arena = document.createElement('div');
    arena.className = 'battle-arena';

    // 1. Barre de score & points
    const topbar = document.createElement('div');
    topbar.className = 'battle-topbar';

    const makePips = (count, cls) =>
      [0, 1, 2]
        .map((i) => `<span class="point-pip ${i < count ? cls : ''}"></span>`)
        .join('');

    const turnLabel =
      eng.phase === 'setup'
        ? 'Préparation'
        : eng.phase === 'choose_active'
          ? 'Remplacement !'
          : eng.phase === 'ended'
            ? 'Terminé'
            : eng.activeTurn === 'player'
              ? `Tour ${eng.turnNumber} · Vous`
              : `Tour ${eng.turnNumber} · IA`;

    topbar.innerHTML = `
      <div class="score-dots" title="Vos points (sur 3)">
        <span>Vous</span>
        ${makePips(eng.player.points, 'player-lit')}
      </div>
      <span class="turn-pill ${eng.activeTurn === 'ai' ? 'ai-turn' : ''}">${turnLabel}</span>
      <div class="score-dots" title="Points de l'IA (sur 3)">
        ${makePips(eng.ai.points, 'ai-lit')}
        <span>IA</span>
      </div>
      <button class="icon-btn" id="battle-quit-btn" title="Quitter le combat" style="width:26px;height:26px;font-size:12px;border-radius:8px;">✕</button>
    `;
    arena.appendChild(topbar);

    // 2. Journal de combat (cliquable pour ouvrir l'historique complet)
    const logStrip = document.createElement('button');
    logStrip.type = 'button';
    logStrip.className = 'battle-log-strip';
    logStrip.title = "Voir l'historique des lancers";
    logStrip.innerHTML = `<span>${eng.logs[0]?.text || ''}</span><span style="opacity:0.75;margin-left:6px;">📜</span>`;
    logStrip.addEventListener('click', () => {
      soundEngine.playSoftPop();
      this._openLogModal();
    });
    arena.appendChild(logStrip);

    // 3. Plateau central (IA en haut, Joueur en bas)
    const board = document.createElement('div');
    board.className = 'battle-board';

    // --- Camp IA ---
    const aiZone = document.createElement('div');
    aiZone.className = 'side-zone';

    const aiBenchRow = document.createElement('div');
    aiBenchRow.className = 'bench-row';
    for (let i = 0; i < 3; i++) {
      aiBenchRow.appendChild(this._createBoardSlot('ai', 'bench', i, eng.ai.bench[i]));
    }

    const aiActiveRow = document.createElement('div');
    aiActiveRow.className = 'active-row';
    aiActiveRow.appendChild(this._createBoardSlot('ai', 'active', 0, eng.ai.active));

    aiZone.appendChild(aiBenchRow);
    aiZone.appendChild(aiActiveRow);
    board.appendChild(aiZone);

    // --- Camp Joueur ---
    const playerZone = document.createElement('div');
    playerZone.className = 'side-zone';

    const playerActiveRow = document.createElement('div');
    playerActiveRow.className = 'active-row';
    playerActiveRow.appendChild(this._createBoardSlot('player', 'active', 0, eng.player.active));
    playerActiveRow.appendChild(this._createStatusIndicatorBox());

    const playerBenchRow = document.createElement('div');
    playerBenchRow.className = 'bench-row';
    for (let i = 0; i < 3; i++) {
      playerBenchRow.appendChild(this._createBoardSlot('player', 'bench', i, eng.player.bench[i]));
    }

    playerZone.appendChild(playerActiveRow);
    playerZone.appendChild(playerBenchRow);
    board.appendChild(playerZone);

    arena.appendChild(board);

    // 4. Barre d'actions
    arena.appendChild(this._createActionsBar());

    // 5. Main du joueur
    arena.appendChild(this._createHandDrawer());

    this.container.appendChild(arena);

    this._flushEvents(arena);

    topbar.querySelector('#battle-quit-btn')?.addEventListener('click', () => {
      soundEngine.playSoftPop();
      this.engine = null;
      this.render();
    });

    if (eng.phase === 'ended') {
      this._renderEndOverlay(arena);
    }
  }

  _createBoardSlot(who, zone, benchIdx, unit) {
    const eng = this.engine;
    const slot = document.createElement('div');
    const isActive = zone === 'active';
    slot.className = `board-slot ${isActive ? 'active-slot' : 'bench-slot'} ${unit ? 'occupied' : ''}`;

    if (unit) {
      slot.dataset.uid = unit.uid;
    }

    const canPromote = who === 'player' && !isActive && unit && eng.phase === 'choose_active';
    const canRetreatTarget = who === 'player' && !isActive && unit && this.retreatMode;

    if (canPromote || canRetreatTarget) {
      slot.classList.add(canPromote ? 'promote-target' : 'drop-ready');
    }

    if (!unit) {
      slot.innerHTML = `<span class="slot-empty-label">${isActive ? 'Poste Actif' : 'Banc'}</span>`;
      return slot;
    }

    const card = unit.card;
    const tMeta = TYPE_META[card.type] || TYPE_META.Vitesse;
    const rMeta = RARITY_META[card.rarity] || RARITY_META.Common;
    const hpPct = Math.max(0, Math.round((unit.hp / unit.maxHp) * 100));
    const weakMeta = card.weakness ? TYPE_META[card.weakness] : null;
    const retreatRule =
      who === 'player' && isActive
        ? eng.getRetreatRule('player')
        : RETREAT_RULES[card.retreatDifficulty || 'Normale'];

    const thumbSrc = card.portraitPath || card.thumbPath || card.imagePath || '';
    const thumbHtml = thumbSrc
      ? `<img class="board-unit-thumb ${isActive ? 'is-active' : 'is-bench'}" src="${thumbSrc}" alt="${card.name}" loading="lazy" onerror="this.src='${card.thumbPath || card.imagePath || ''}'" />`
      : '';

    const statusBadge = unit.paralyzed
      ? `<span class="unit-status-badge">⚡ PARALYSÉE</span>`
      : unit.asleep
        ? `<span class="unit-status-badge" style="background:#dbeafe;color:#1e40af;">💤 ENDORMIE</span>`
        : unit.confused
          ? `<span class="unit-status-badge" style="background:#fce7f3;color:#9d174d;">💫 CONFUSE</span>`
          : unit.attackLocked
            ? `<span class="unit-status-badge" style="background:#fee2e2;color:#991b1b;">🔒 BLOQUÉE</span>`
            : '';

    slot.innerHTML = `
      ${statusBadge}
      <div class="board-unit-layout">
        ${thumbHtml}
        <div class="board-unit-meta">
          <div class="unit-top">
            <div style="display:flex;align-items:center;gap:3px;min-width:0;">
              <span class="type-dot" style="background:${tMeta.color};width:13px;height:13px;font-size:8px;flex-shrink:0;">${tMeta.icon}</span>
              <span class="unit-name">${card.name}${rMeta.isEx ? ' <span style="color:#d97706;">EX</span>' : ''}</span>
            </div>
            <span class="unit-hp-num">${unit.hp}/${unit.maxHp}</span>
          </div>
          <div class="hp-bar-track">
            <div class="hp-bar-fill ${hpPct <= 35 ? 'low' : ''}" style="width:${hpPct}%"></div>
          </div>
          ${
            isActive
              ? `<div style="display:flex;justify-content:space-between;align-items:center;font-size:8.5px;color:#64748b;font-weight:700;margin-top:2px;gap:4px;">
                   <span>Faib: ${weakMeta ? weakMeta.icon + ' +20' : '—'}</span>
                   <span style="color:${retreatRule.badgeColor};background:${retreatRule.badgeBg};padding:1px 5px;border-radius:99px;">Ret: ${retreatRule.label}</span>
                 </div>`
              : `<div style="font-size:8px;color:#64748b;font-weight:700;">Ret: ${retreatRule.label}</div>`
          }
        </div>
      </div>
    `;

    slot.addEventListener('click', async () => {
      if (this.busy) return;
      if (canPromote) {
        soundEngine.playClick();
        const prevTurn = eng.activeTurn;
        eng.promoteBenchToActive(benchIdx);
        this.render();
        if (eng.phase === 'playing' && eng.activeTurn === 'ai' && prevTurn !== 'ai') {
          await this._runAiTurn();
        }
        return;
      }

      if (canRetreatTarget) {
        await this._handlePlayerRetreat(benchIdx);
        return;
      }

      openCardModal(card, storage.getOwnedCount(card.id));
    });

    return slot;
  }

  /**
   * Encart latéral des bonus actifs & règle du tour (remplace l'ancienne Zone d'Énergie)
   */
  _createStatusIndicatorBox() {
    const eng = this.engine;
    const p = eng.player;
    const box = document.createElement('div');
    box.className = 'coin-hud-box';

    const buffs = [];
    if (p.damageBuff > 0) buffs.push(`+${p.damageBuff} Dégâts`);
    if (p.bonusFlips > 0) buffs.push(`+${p.bonusFlips} Pièce`);
    if (p.easyRetreatThisTurn) buffs.push('Retraite Facile');

    box.innerHTML = `
      <span class="coin-hud-title">Destin</span>
      <div class="coin-hud-emblem">🪙</div>
      <div class="coin-hud-info">
        ${
          buffs.length > 0
            ? `<span style="color:#15803d;font-weight:900;">${buffs.join(' · ')}</span>`
            : `<span>Deck : ${p.library.length} cartes</span>`
        }
      </div>
    `;
    return box;
  }

  _createActionsBar() {
    const eng = this.engine;
    const bar = document.createElement('div');
    bar.className = 'battle-actions-bar';

    if (eng.phase === 'setup') {
      const btn = document.createElement('button');
      btn.className = 'btn btn-primary';
      btn.disabled = !eng.player.active;
      btn.textContent = eng.player.active
        ? '🏁 Lancer la Course !'
        : '👇 Touchez une Uma Musume en main pour le Poste Actif';
      btn.addEventListener('click', () => {
        soundEngine.playPackBurst();
        eng.startBattle();
        this.render();
      });
      bar.appendChild(btn);
      return bar;
    }

    if (eng.phase === 'choose_active') {
      bar.innerHTML = `
        <div style="text-align:center;font-size:12px;font-weight:800;color:var(--turf-600);padding:4px;">
          👆 Touchez une Uma Musume de votre Banc pour l'envoyer au Poste Actif !
        </div>
      `;
      return bar;
    }

    if (eng.activeTurn !== 'player' || this.busy) {
      bar.innerHTML = `
        <div style="text-align:center;font-size:12px;font-weight:800;color:#be123c;padding:4px;">
          ⏳ ${eng.ai.name} prépare son action…
        </div>
      `;
      return bar;
    }

    const active = eng.player.active;
    if (active) {
      const atkRow = document.createElement('div');
      atkRow.className = 'attack-buttons-row';

      active.card.attacks.forEach((atk, idx) => {
        const check = eng.canUseAttack('player', idx);
        const btn = document.createElement('button');
        btn.className = `atk-btn ${check.ok ? 'ready' : ''}`;
        btn.disabled = !check.ok;

        const badge = formatAttackFlipBadge(atk);
        const pwr = formatAttackPowerLabel(atk);

        btn.innerHTML = `
          <div class="atk-btn-top">
            <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${badge} ${atk.name}</span>
            <span style="flex-shrink:0;color:#b45309;">${pwr}${eng.player.damageBuff ? `+${eng.player.damageBuff}` : ''}</span>
          </div>
          <div class="atk-btn-sub">${atk.effect || 'Lancer de pièce'}</div>
        `;

        btn.addEventListener('click', () => this._handlePlayerAttack(idx));
        atkRow.appendChild(btn);
      });

      bar.appendChild(atkRow);
    }

    const util = document.createElement('div');
    util.className = 'utility-row';

    const retreatCheck = eng.canAttemptRetreat('player');
    const rule = eng.getRetreatRule('player');

    const retreatBtn = document.createElement('button');
    retreatBtn.className = `btn btn-sm ${this.retreatMode ? 'btn-gold' : 'btn-ghost'}`;
    retreatBtn.disabled = !retreatCheck.ok;
    retreatBtn.textContent = this.retreatMode
      ? 'Choisissez un Banc… (Annuler)'
      : `🔄 Retraite (${rule.label} · ${rule.short})`;
    retreatBtn.addEventListener('click', () => {
      soundEngine.playSoftPop();
      this.retreatMode = !this.retreatMode;
      this.render();
    });

    const endTurnBtn = document.createElement('button');
    endTurnBtn.className = 'btn btn-ghost btn-sm';
    endTurnBtn.textContent = 'Passer ➔';
    endTurnBtn.addEventListener('click', () => {
      soundEngine.playTurnChange();
      this.retreatMode = false;
      eng.endTurn();
      this.render();
      this._runAiTurn();
    });

    util.appendChild(retreatBtn);
    util.appendChild(endTurnBtn);
    bar.appendChild(util);

    return bar;
  }

  _createHandDrawer() {
    const eng = this.engine;
    const drawer = document.createElement('div');
    drawer.className = 'battle-hand';

    if (eng.player.hand.length === 0) {
      drawer.innerHTML = `<span style="font-size:11px;color:#64748b;margin:auto;">Main vide</span>`;
      return drawer;
    }

    eng.player.hand.forEach((cardId, idx) => {
      const card = CARD_BY_ID[cardId];
      if (!card) return;
      const tMeta = TYPE_META[card.type] || TYPE_META.Vitesse;
      const isSup = card.type === 'Support';

      const pill = document.createElement('div');
      pill.className = `hand-card-pill ${isSup ? 'is-support' : ''}`;
      const thumbSrc = card.portraitPath || card.thumbPath || card.imagePath || '';
      pill.innerHTML = `
        <div class="hand-pill-row">
          ${thumbSrc ? `<img class="hand-card-thumb" src="${thumbSrc}" alt="${card.name}" loading="lazy" onerror="this.src='${card.thumbPath || card.imagePath || ''}'" />` : ''}
          <div class="hand-pill-info">
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:9.5px;font-weight:800;gap:3px;">
              <span>${tMeta.icon}</span>
              <span style="color:${isSup ? '#a16207' : '#dc2626'}">${isSup ? 'SUP' : `${card.hp} PV`}</span>
            </div>
            <div style="font-size:10px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
              ${card.name}
            </div>
            <div style="font-size:8px;color:#475569;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
              ${isSup ? card.supportEffect : card.attacks[0]?.name || ''}
            </div>
          </div>
        </div>
      `;

      pill.addEventListener('click', async () => {
        if (this.busy) return;
        if (eng.phase === 'setup') {
          const res = eng.placeSetupUma(idx);
          if (!res.ok) this.onToast(res.reason);
          else soundEngine.playClick();
          this.render();
          return;
        }

        if (eng.phase !== 'playing' || eng.activeTurn !== 'player') {
          this.onToast('Attendez votre tour.');
          return;
        }

        if (isSup) {
          if (eng.player.supportPlayedThisTurn) {
            this.onToast('Une seule carte Support par tour.');
            return;
          }
          const coinCount = eng.getSupportCoinCount(card);
          let coinResults = [];
          if (coinCount > 0) {
            this.busy = true;
            coinResults = await launchCoinFlip({
              title: `${card.name} (Support)`,
              subtitle: card.supportEffect,
              mode: 'fixed',
              count: coinCount,
            });
            this.busy = false;
          }

          const res = eng.playSupportCard('player', idx, coinResults);
          if (!res.ok) this.onToast(res.reason);
          else {
            soundEngine.playSupportBoost();
            this.onToast(`${card.name} activée !`);
          }
          this.render();
        } else {
          const res = eng.playUmaToBench('player', idx);
          if (!res.ok) this.onToast(res.reason);
          else soundEngine.playClick();
          this.render();
        }
      });

      drawer.appendChild(pill);
    });

    return drawer;
  }

  async _handlePlayerRetreat(benchIdx) {
    const eng = this.engine;
    const rule = eng.getRetreatRule('player');
    this.retreatMode = false;
    this.busy = true;

    const coinResults = await launchCoinFlip({
      title: `Jet de Retraite — ${eng.player.active.card.name}`,
      subtitle: `Difficulté ${rule.label} : ${rule.short} requise`,
      mode: 'fixed',
      count: rule.flipsCount,
    });

    const res = eng.attemptRetreat('player', benchIdx, coinResults);
    this.busy = false;

    if (res.ok && res.success) {
      soundEngine.playSupportBoost();
      this.onToast('Retraite réussie !');
    } else {
      this.onToast('Retraite échouée (Pile) : vous pouvez toujours attaquer.');
    }
    this.render();
  }

  async _handlePlayerAttack(attackIndex) {
    const eng = this.engine;
    const atk = eng.player.active?.card.attacks[attackIndex];
    if (!atk) return;

    this.busy = true;
    this.retreatMode = false;

    const spec = eng.getAttackFlipSpec('player', attackIndex);
    const coinResults = await launchCoinFlip({
      title: `${eng.player.active.card.name} — ${atk.name}`,
      subtitle: atk.effect || '',
      mode: spec.mode,
      count: spec.count,
    });

    const strong = (atk.baseDamage || 0) >= 70 || coinResults.filter(Boolean).length >= 2;
    soundEngine.playAttack(strong);
    eng.executeAttack('player', attackIndex, coinResults);
    this.busy = false;
    this.render();

    if (eng.phase === 'playing' && eng.activeTurn === 'ai') {
      await this._runAiTurn();
    }
  }

  async _runAiTurn() {
    const eng = this.engine;
    if (!eng || eng.phase !== 'playing' || eng.activeTurn !== 'ai') return;

    this.busy = true;
    this.render();
    await sleep(550);

    const actions = eng.computeAiTurnActions();
    for (const act of actions) {
      if (!this.engine || eng.phase !== 'playing' || eng.activeTurn !== 'ai') break;

      if (act.type === 'bench') {
        const idx = eng.ai.hand.indexOf(act.cardId);
        if (idx !== -1) {
          eng.playUmaToBench('ai', idx);
          soundEngine.playSoftPop();
          this.render();
          await sleep(450);
        }
      } else if (act.type === 'support') {
        const idx = eng.ai.hand.indexOf(act.cardId);
        if (idx !== -1) {
          const card = CARD_BY_ID[act.cardId];
          const coinCount = eng.getSupportCoinCount(card);
          let coinResults = [];
          if (coinCount > 0) {
            coinResults = await launchCoinFlip({
              title: `${card.name} (IA)`,
              subtitle: card.supportEffect,
              mode: 'fixed',
              count: coinCount,
            });
          }
          eng.playSupportCard('ai', idx, coinResults);
          soundEngine.playSupportBoost();
          this.render();
          await sleep(520);
        }
      } else if (act.type === 'retreat') {
        const rule = eng.getRetreatRule('ai');
        const coinResults = await launchCoinFlip({
          title: `Retraite IA — ${eng.ai.active.card.name}`,
          subtitle: `Difficulté ${rule.label} (${rule.short})`,
          mode: 'fixed',
          count: rule.flipsCount,
        });
        eng.attemptRetreat('ai', act.benchIndex, coinResults);
        this.render();
        await sleep(500);
      } else if (act.type === 'tryAttack') {
        const chosenIdx = eng.pickBestAiAttackIndex();
        if (chosenIdx !== -1) {
          const atk = eng.ai.active.card.attacks[chosenIdx];
          const spec = eng.getAttackFlipSpec('ai', chosenIdx);
          const coinResults = await launchCoinFlip({
            title: `${eng.ai.active.card.name} (IA) — ${atk.name}`,
            subtitle: atk.effect || '',
            mode: spec.mode,
            count: spec.count,
          });
          soundEngine.playAttack((atk.baseDamage || 0) >= 70 || coinResults.filter(Boolean).length >= 2);
          eng.executeAttack('ai', chosenIdx, coinResults);
          this.render();
          await sleep(480);
        } else {
          soundEngine.playTurnChange();
          eng.endTurn();
          this.render();
        }
      }
    }

    this.busy = false;
    this.render();
  }

  _openLogModal() {
    if (!this.engine) return;
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const logsHtml = this.engine.logs
      .map(
        (l) =>
          `<div style="font-size:11.5px;padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:left;width:100%;">${l.text}</div>`
      )
      .join('');

    backdrop.innerHTML = `
      <div class="modal-card" style="align-items:stretch;">
        <div style="font-size:14px;font-weight:900;text-align:center;">📜 Historique du Duel</div>
        <div style="max-height:300px;overflow-y:auto;border:1px solid #e2e8f0;border-radius:12px;background:#fff;">
          ${logsHtml}
        </div>
        <button class="btn btn-ghost btn-sm" id="close-log-btn">Fermer</button>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.remove();
    });
    backdrop.querySelector('#close-log-btn')?.addEventListener('click', () => {
      soundEngine.playClick();
      backdrop.remove();
    });

    const host = document.querySelector('.phone-shell') || document.body;
    host.appendChild(backdrop);
  }

  _flushEvents(arena) {
    const events = this.engine.consumeEvents();
    events.forEach((ev) => {
      if (ev.kind === 'ko') {
        soundEngine.playKO();
        return;
      }
      if (!ev.targetUid) return;
      const el = arena.querySelector(`[data-uid="${ev.targetUid}"]`);
      if (!el) return;

      if (ev.kind === 'damage') {
        el.classList.add('unit-hit');
        const fx = document.createElement('span');
        fx.className = 'float-fx dmg';
        fx.textContent = `-${ev.amount}${ev.weakness ? ' ⚡' : ''}`;
        el.appendChild(fx);
      } else if (ev.kind === 'heal') {
        soundEngine.playHeal();
        const fx = document.createElement('span');
        fx.className = 'float-fx heal';
        fx.textContent = `+${ev.amount} PV`;
        el.appendChild(fx);
      }
    });
  }

  _renderEndOverlay(arena) {
    const eng = this.engine;
    const won = eng.winner === 'player';

    if (!this.resultRecorded) {
      this.resultRecorded = true;
      storage.recordBattleResult(won);
      if (won) soundEngine.playVictory();
      else soundEngine.playDefeat();
    }

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card" style="text-align:center;">
        <div style="font-size:48px;">${won ? '🏆' : '🏁'}</div>
        <h2 style="margin:0;font-size:21px;font-weight:900;color:${won ? 'var(--turf-600)' : '#be123c'};">
          ${won ? 'Victoire !' : 'Défaite…'}
        </h2>
        <p style="margin:0;font-size:13px;color:#475569;line-height:1.4;">${eng.winReason}</p>
        <div style="font-size:12px;font-weight:800;background:var(--surface);padding:6px 12px;border-radius:99px;">
          Score final : Vous ${eng.player.points} — ${eng.ai.points} IA
        </div>
        <div style="display:flex;gap:8px;width:100%;margin-top:6px;">
          <button class="btn btn-primary" id="end-rematch" style="flex:1;">🔄 Rejouer</button>
          <button class="btn btn-gold" id="end-packs" style="flex:1;">🎁 Boosters</button>
        </div>
        <button class="btn btn-ghost btn-sm" id="end-lobby">Retour à l'Arène</button>
      </div>
    `;

    arena.appendChild(backdrop);

    backdrop.querySelector('#end-rematch')?.addEventListener('click', () => {
      soundEngine.playClick();
      this._startNewMatch(null);
    });
    backdrop.querySelector('#end-packs')?.addEventListener('click', () => {
      soundEngine.playClick();
      this.engine = null;
      this.onGoPacks();
    });
    backdrop.querySelector('#end-lobby')?.addEventListener('click', () => {
      soundEngine.playClick();
      this.engine = null;
      this.render();
    });
  }
}

  Object.assign(ns, { BattleView });
})(window.UmaTCG = window.UmaTCG || {});
