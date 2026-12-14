/**
 * Moteur de combat rapide format TCG Pocket — 100 % Lancer de Pièce (Zéro Énergie)
 * - Terrain : 1 Poste Actif + 3 places de Banc max
 * - Victoire : Premier à 3 Points (1 pt par Uma K.O., 2 pts si ★★ EX)
 * - Attaques & Retraites pilotées exclusivement par lancers de pièce
 * - IA intelligente évaluant les probabilités de succès des attaques & retraites
 */

((ns) => {
  const { CARD_BY_ID, RARITY_META, RETREAT_RULES, RIVAL_DECKS } = ns;

let instanceCounter = 1;

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createUmaInstance(cardId) {
  const card = CARD_BY_ID[cardId];
  return {
    uid: `inst-${instanceCounter++}`,
    card,
    hp: card.hp,
    maxHp: card.hp,
    paralyzed: false,
    asleep: false,
    confused: false,
    attackLocked: false,
    enteredActiveTurn: 0,
    talentBlocked: false,
  };
}

function drawOpeningHand(deckIds) {
  let deck = shuffle(deckIds);
  for (let attempt = 0; attempt < 15; attempt++) {
    const hand = deck.slice(0, 5);
    const hasUma = hand.some((id) => CARD_BY_ID[id]?.type !== 'Support');
    if (hasUma) {
      return { hand, library: deck.slice(5) };
    }
    deck = shuffle(deckIds);
  }
  return { hand: deck.slice(0, 5), library: deck.slice(5) };
}

/**
 * Calcule la probabilité de réussite et les dégâts espérés d'une attaque pour l'IA
 */
function evaluateAttackOdds(atk, defender, attackerType) {
  const weakBonus = defender && defender.card.weakness === attackerType ? 20 : 0;
  const defHp = defender ? defender.hp : 120;

  if (atk.flipsCount === 'untilTails') {
    const expDmg = atk.damagePerHeads * 1.0 + weakBonus * 0.5;
    const koChance = defHp <= atk.damagePerHeads + weakBonus ? 0.5 : 0.25;
    return { expectedDmg: expDmg, successProb: 0.5, koChance };
  }

  const n = atk.flipsCount || 1;
  const allTailsProb = Math.pow(0.5, n);
  const allHeadsProb = Math.pow(0.5, n);

  if (atk.failOnAllTails) {
    const successProb = 1 - allTailsProb;
    const avgHeadsGivenSuccess = (n * 0.5) / successProb;
    const avgDmgGivenSuccess =
      (atk.baseDamage || 0) +
      avgHeadsGivenSuccess * (atk.damagePerHeads || 0) +
      (allHeadsProb / successProb) * (atk.bonusOnAllHeads || 0) +
      weakBonus;
    const expDmg = successProb * avgDmgGivenSuccess;
    const koChance = (atk.baseDamage || 0) + weakBonus >= defHp ? successProb : 0.2;
    return { expectedDmg: expDmg, successProb, koChance };
  }

  // Attaque 1 : baseDamage garanti + bonus sur Face
  const expDmg = (atk.baseDamage || 0) + n * 0.5 * (atk.damagePerHeads || 0) + weakBonus;
  const koChance = (atk.baseDamage || 0) + weakBonus >= defHp ? 1.0 : 0.25;
  return { expectedDmg: expDmg, successProb: 1.0, koChance };
}

class BattleEngine {
  constructor(playerDeckIds, rivalIndex = null) {
    const rival =
      rivalIndex !== null
        ? RIVAL_DECKS[rivalIndex % RIVAL_DECKS.length]
        : RIVAL_DECKS[Math.floor(Math.random() * RIVAL_DECKS.length)];

    this.rivalMeta = rival;
    this.turnNumber = 1;
    this.activeTurn = 'player'; // 'player' | 'ai'
    this.phase = 'setup'; // 'setup' | 'playing' | 'choose_active' | 'ended'
    this.winner = null;
    this.winReason = '';
    this.logs = [];
    this.events = [];

    this.player = this._createSide('Vous', playerDeckIds);
    this.ai = this._createSide(rival.name, rival.cards);

    this._setupAiBoard();
    this.log(`Duel 100 % Lancer de Pièce contre ${rival.name} ! Choisissez votre Uma Active.`);
  }

  _createSide(name, deckIds) {
    const { hand, library } = drawOpeningHand(deckIds);
    return {
      name,
      points: 0,
      hand,
      library,
      discard: [],
      active: null,
      bench: [],
      supportPlayedThisTurn: false,
      trainerBlockedThisTurn: false,
      retreatAttemptedThisTurn: false,
      easyRetreatThisTurn: false,
      damageBuff: 0,
      bonusFlips: 0,
    };
  }

  _setupAiBoard() {
    const umaHandIndices = [];
    this.ai.hand.forEach((id, idx) => {
      if (CARD_BY_ID[id]?.type !== 'Support') umaHandIndices.push(idx);
    });

    umaHandIndices.sort((a, b) => (CARD_BY_ID[this.ai.hand[b]].hp || 0) - (CARD_BY_ID[this.ai.hand[a]].hp || 0));

    if (umaHandIndices.length > 0) {
      const bestIdx = umaHandIndices[0];
      const activeId = this.ai.hand.splice(bestIdx, 1)[0];
      this.ai.active = createUmaInstance(activeId);
    }

    for (let i = this.ai.hand.length - 1; i >= 0; i--) {
      if (this.ai.bench.length >= 3) break;
      const id = this.ai.hand[i];
      if (CARD_BY_ID[id]?.type !== 'Support') {
        this.ai.hand.splice(i, 1);
        this.ai.bench.push(createUmaInstance(id));
      }
    }
  }

  log(text) {
    this.logs.unshift({ id: Date.now() + Math.random(), text });
    if (this.logs.length > 40) this.logs.pop();
  }

  pushEvent(ev) {
    this.events.push(ev);
  }

  consumeEvents() {
    const out = [...this.events];
    this.events = [];
    return out;
  }

  getSide(who) {
    return who === 'player' ? this.player : this.ai;
  }

  getOpponent(who) {
    return who === 'player' ? this.ai : this.player;
  }

  placeSetupUma(handIndex) {
    if (this.phase !== 'setup') return { ok: false, reason: 'Hors phase de préparation.' };
    const cardId = this.player.hand[handIndex];
    const card = CARD_BY_ID[cardId];
    if (!card || card.type === 'Support') {
      return { ok: false, reason: 'Sélectionnez une Uma Musume (pas une carte Support).' };
    }

    if (!this.player.active) {
      this.player.hand.splice(handIndex, 1);
      this.player.active = createUmaInstance(cardId);
      return { ok: true, slot: 'active', card };
    }

    if (this.player.bench.length < 3) {
      this.player.hand.splice(handIndex, 1);
      this.player.bench.push(createUmaInstance(cardId));
      return { ok: true, slot: 'bench', card };
    }

    return { ok: false, reason: 'Votre Banc est déjà plein (3 max).' };
  }

  startBattle() {
    if (this.phase !== 'setup') return { ok: false };
    if (!this.player.active) {
      return { ok: false, reason: 'Placez d’abord une Uma Musume en Poste Actif.' };
    }
    this.phase = 'playing';
    this.activeTurn = 'player';
    this.log(`🏁 La course démarre ! Tour 1 — À vous de jouer.`);
    return { ok: true };
  }

  drawCards(who, count = 1) {
    const side = this.getSide(who);
    const drawn = [];
    for (let i = 0; i < count; i++) {
      if (side.library.length === 0) break;
      const cardId = side.library.shift();
      side.hand.push(cardId);
      drawn.push(cardId);
    }
    return drawn;
  }

  playUmaToBench(who, handIndex) {
    if (this.phase !== 'playing' || this.activeTurn !== who) {
      return { ok: false, reason: 'Ce n’est pas votre tour.' };
    }
    const side = this.getSide(who);
    if (side.bench.length >= 3) {
      return { ok: false, reason: 'Le Banc est plein (3 Uma max).' };
    }
    const cardId = side.hand[handIndex];
    const card = CARD_BY_ID[cardId];
    if (!card || card.type === 'Support') {
      return { ok: false, reason: 'Cette carte n’est pas une Uma Musume.' };
    }

    side.hand.splice(handIndex, 1);
    const inst = createUmaInstance(cardId);
    side.bench.push(inst);
    this.log(`${side.name} place ${card.name} sur le Banc.`);
    return { ok: true, inst };
  }

  /**
   * Retourne si la carte Support demande un lancer de pièce avant exécution
   */
  getSupportCoinCount(card) {
    if (!card || card.type !== 'Support') return 0;
    return card.supportAction?.kind === 'coinDraw' ? 1 : 0;
  }

  playSupportCard(who, handIndex, coinResults = []) {
    if (this.phase !== 'playing' || this.activeTurn !== who) {
      return { ok: false, reason: 'Ce n’est pas votre tour.' };
    }
    const side = this.getSide(who);
    if (side.supportPlayedThisTurn) {
      return { ok: false, reason: 'Une seule carte Support par tour.' };
    }
    if (side.trainerBlockedThisTurn) {
      return { ok: false, reason: 'Les cartes Trainer sont bloquées ce tour-ci !' };
    }
    const cardId = side.hand[handIndex];
    const card = CARD_BY_ID[cardId];
    if (!card || card.type !== 'Support') {
      return { ok: false, reason: 'Ce n’est pas une carte Support.' };
    }

    side.hand.splice(handIndex, 1);
    side.discard.push(cardId);
    side.supportPlayedThisTurn = true;

    const opp = this.getOpponent(who);
    const action = card.supportAction || { kind: 'drawFixed', count: 2 };
    if (action.kind === 'coinDraw') {
      const isHeads = coinResults.length ? Boolean(coinResults[0]) : Math.random() < 0.5;
      const count = isHeads ? action.headsCount : action.tailsCount;
      const drawn = this.drawCards(who, count);
      this.log(
        `🪙 ${card.name} (${isHeads ? 'FACE' : 'PILE'}) : ${side.name} pioche ${drawn.length} carte(s) !`
      );
    } else if (action.kind === 'healAll' || action.kind === 'healAllCleanse') {
      const targets = [side.active, ...side.bench].filter(Boolean);
      targets.forEach((u) => {
        const healed = Math.min(action.amount, u.maxHp - u.hp);
        u.hp += healed;
        if (action.kind === 'healAllCleanse') {
          u.paralyzed = false;
          u.asleep = false;
          u.confused = false;
        }
        if (healed > 0) this.pushEvent({ kind: 'heal', who, targetUid: u.uid, amount: healed });
      });
      this.log(
        `${side.name} joue ${card.name} : +${action.amount} PV à toute l’équipe${action.kind === 'healAllCleanse' ? ' et États Spéciaux retirés' : ''} !`
      );
    } else if (action.kind === 'comebackDamageBuff') {
      const bonus = side.points < opp.points ? action.amount : (action.fallback || 20);
      side.damageBuff += bonus;
      this.log(`${side.name} joue ${card.name} : +${bonus} dégâts ce tour-ci !`);
    } else if (action.kind === 'bonusFlipBuff') {
      side.bonusFlips += action.count;
      this.log(`${side.name} joue ${card.name} : +${action.count} pièce bonus sur la prochaine attaque !`);
    } else if (action.kind === 'damageBuff') {
      side.damageBuff += action.amount;
      this.log(`${side.name} joue ${card.name} : +${action.amount} dégâts sur la prochaine attaque !`);
    } else if (action.kind === 'retreatBoost') {
      side.easyRetreatThisTurn = true;
      this.log(`${side.name} joue ${card.name} : Retraite Facile activée ce tour !`);
    } else if (action.kind === 'retreatAndHeal') {
      side.easyRetreatThisTurn = true;
      if (side.active) {
        const healed = Math.min(action.heal, side.active.maxHp - side.active.hp);
        side.active.hp += healed;
        if (healed > 0) this.pushEvent({ kind: 'heal', who, targetUid: side.active.uid, amount: healed });
      }
      this.log(`${side.name} joue ${card.name} : Retraite Facile + ${action.heal} PV soignés !`);
    } else if (action.kind === 'retreatAndDraw') {
      side.easyRetreatThisTurn = true;
      const drawn = this.drawCards(who, action.count || 2);
      this.log(`${side.name} joue ${card.name} : Retraite Facile + ${drawn.length} carte(s) piochée(s) !`);
    } else if (action.kind === 'drawFixed') {
      const drawn = this.drawCards(who, action.count || 3);
      this.log(`${side.name} joue ${card.name} : pioche ${drawn.length} carte(s) !`);
    } else if (action.kind === 'recycleDraw') {
      const toRecycle = side.discard.splice(0, action.recycle || 3);
      side.library = shuffle([...side.library, ...toRecycle]);
      const drawn = this.drawCards(who, action.draw || 1);
      this.log(`${side.name} joue ${card.name} : ${toRecycle.length} carte(s) recyclée(s) et +${drawn.length} pioche !`);
    } else if (action.kind === 'searchRareUma') {
      const idx = side.library.findIndex((id) => {
        const c = CARD_BY_ID[id];
        return c && c.type !== 'Support' && (c.tier === 'SSR' || c.tier === 'SR');
      });
      if (idx !== -1) {
        const [found] = side.library.splice(idx, 1);
        side.hand.push(found);
        side.library = shuffle(side.library);
        this.log(`${side.name} joue ${card.name} : trouve ${CARD_BY_ID[found].name} dans son deck !`);
      } else {
        this.drawCards(who, 1);
        this.log(`${side.name} joue ${card.name} : aucune SR/SSR restante, pioche 1 carte.`);
      }
    } else if (action.kind === 'searchCombo') {
      const foundNames = [];
      const supIdx = side.library.findIndex((id) => CARD_BY_ID[id]?.type === 'Support');
      if (supIdx !== -1) {
        const [f] = side.library.splice(supIdx, 1);
        side.hand.push(f);
        foundNames.push(CARD_BY_ID[f].name);
      }
      const umaIdx = side.library.findIndex((id) => CARD_BY_ID[id]?.type !== 'Support');
      if (umaIdx !== -1) {
        const [f] = side.library.splice(umaIdx, 1);
        side.hand.push(f);
        foundNames.push(CARD_BY_ID[f].name);
      }
      side.library = shuffle(side.library);
      this.log(`${side.name} joue ${card.name} : ajoute ${foundNames.join(' & ') || '0 carte'} à sa main !`);
    } else if (action.kind === 'disruptTrainer') {
      const trIdx = opp.hand.findIndex((id) => CARD_BY_ID[id]?.type === 'Support');
      if (trIdx !== -1) {
        const [rem] = opp.hand.splice(trIdx, 1);
        opp.library.push(rem);
        this.log(`${side.name} joue ${card.name} : renvoie ${CARD_BY_ID[rem].name} sous le deck adverse !`);
      } else {
        this.drawCards(who, action.draw || 1);
        this.log(`${side.name} joue ${card.name} : aucun Trainer en main adverse, pioche 1 carte.`);
      }
    }

    // Talent 'supportDraw' sur l'Uma active
    if (side.active && !side.active.talentBlocked && side.active.card.talent?.kind === 'supportDraw') {
      this.drawCards(who, 1);
      this.log(`✨ Talent ${side.active.card.talent.name} : pioche 1 carte bonus !`);
    }

    return { ok: true, card };
  }

  /**
   * Règle de retraite active pour le joueur courant
   */
  getRetreatRule(who) {
    const side = this.getSide(who);
    if (!side.active) return RETREAT_RULES.Normale;
    if (side.easyRetreatThisTurn) return RETREAT_RULES.Facile;
    let cost = side.active.card.retreatCost || 2;
    if (!side.active.talentBlocked && side.active.card.talent?.kind === 'retreatReduce') {
      cost = Math.max(1, cost - 1);
    }
    if (side.active.card.rarityBonus?.kind === 'bonusRetreatReduce' && side.points >= 1) {
      cost = Math.max(1, cost - 1);
    }
    const diff = cost <= 1 ? 'Facile' : cost === 2 ? 'Normale' : 'Difficile';
    return RETREAT_RULES[diff] || RETREAT_RULES.Normale;
  }

  canAttemptRetreat(who) {
    if (this.phase !== 'playing' || this.activeTurn !== who) return { ok: false, reason: 'Pas votre tour.' };
    const side = this.getSide(who);
    if (!side.active) return { ok: false, reason: 'Aucune Uma Active.' };
    if (side.active.paralyzed) return { ok: false, reason: `${side.active.card.name} est Paralysée !` };
    if (side.active.asleep) return { ok: false, reason: `${side.active.card.name} est Endormie !` };
    if (side.retreatAttemptedThisTurn) return { ok: false, reason: '1 seule tentative de retraite par tour.' };
    if (side.bench.length === 0) return { ok: false, reason: 'Aucune Uma sur le Banc.' };
    return { ok: true, rule: this.getRetreatRule(who) };
  }

  /**
   * Tente de battre en retraite via un lancer de pièce (1 tentative par tour)
   */
  attemptRetreat(who, benchIndex, coinResults = []) {
    const check = this.canAttemptRetreat(who);
    if (!check.ok) return check;

    const side = this.getSide(who);
    if (!side.bench[benchIndex]) {
      return { ok: false, reason: 'Emplacement de Banc vide.' };
    }

    const rule = check.rule;
    side.retreatAttemptedThisTurn = true;

    const flips =
      coinResults.length >= rule.flipsCount
        ? coinResults.slice(0, rule.flipsCount)
        : Array.from({ length: rule.flipsCount }, () => Math.random() < 0.5);

    const headsCount = flips.filter(Boolean).length;
    const coinText = flips.map((f) => (f ? 'FACE' : 'PILE')).join(', ');

    if (headsCount >= rule.requiredHeads) {
      const oldActive = side.active;
      const newActive = side.bench[benchIndex];
      oldActive.confused = false;
      oldActive.attackLocked = false;
      newActive.enteredActiveTurn = this.turnNumber;
      side.bench[benchIndex] = oldActive;
      side.active = newActive;
      this.log(`🪙 Retraite réussie (${coinText}) ! ${newActive.card.name} entre en piste !`);
      return { ok: true, success: true, flips };
    }

    this.log(`🪙 Retraite échouée (${coinText}) : ${side.active.card.name} reste sur le Poste Actif.`);
    return { ok: true, success: false, flips };
  }

  canUseAttack(who, attackIndex) {
    if (this.phase !== 'playing' || this.activeTurn !== who) return { ok: false, reason: 'Pas votre tour.' };
    const side = this.getSide(who);
    if (!side.active) return { ok: false, reason: 'Aucune Uma Active.' };
    if (side.active.paralyzed) return { ok: false, reason: 'Paralysée ce tour !' };
    if (side.active.asleep) return { ok: false, reason: 'Endormie ce tour !' };
    if (side.active.attackLocked) return { ok: false, reason: 'Attaque bloquée ce tour !' };
    const atk = side.active.card.attacks[attackIndex];
    if (!atk) return { ok: false, reason: 'Attaque introuvable.' };
    return { ok: true, attack: atk };
  }

  /**
   * Spécification de lancer de pièces pour l'UI 3D (`fixed` ou `untilTails`)
   */
  getAttackFlipSpec(who, attackIndex) {
    const side = this.getSide(who);
    const atk = side.active?.card.attacks[attackIndex];
    if (!atk) return { mode: 'fixed', count: 1 };

    if (atk.flipsCount === 'untilTails') {
      return { mode: 'untilTails', count: 1 };
    }
    return {
      mode: 'fixed',
      count: (atk.flipsCount || 1) + (side.bonusFlips || 0),
    };
  }

  _applyStatus(unit, status, label) {
    if (!unit || !status || unit.hp <= 0) return false;
    if (unit.card.rarityBonus?.kind === 'statusImmune') {
      this.log(`🛡️ ${unit.card.name} est immunisée aux États Spéciaux !`);
      return false;
    }
    if (status === 'paralyzed') {
      unit.paralyzed = true;
      this.log(`⚡ ${unit.card.name} est Paralysée !`);
    } else if (status === 'asleep') {
      unit.asleep = true;
      this.log(`💤 ${unit.card.name} est Endormie !`);
    } else if (status === 'confused') {
      unit.confused = true;
      this.log(`💫 ${unit.card.name} est Confuse !`);
    }
    return true;
  }

  /**
   * Exécute l'attaque avec les lancers de pièces fournis par `coinFlip.js`
   */
  executeAttack(who, attackIndex, coinResults = []) {
    const check = this.canUseAttack(who, attackIndex);
    if (!check.ok) return check;

    const side = this.getSide(who);
    const oppWho = who === 'player' ? 'ai' : 'player';
    const opp = this.getOpponent(who);
    const attacker = side.active;
    const defender = opp.active;
    const atk = check.attack;

    // Vérification Confusion (Pile = 20 dégâts à soi-même et l'attaque échoue)
    if (attacker.confused) {
      const confFlip = Math.random() < 0.5;
      if (!confFlip) {
        attacker.hp = Math.max(0, attacker.hp - 20);
        this.pushEvent({ kind: 'damage', who, targetUid: attacker.uid, amount: 20, weakness: false });
        this.log(`💫 ${attacker.card.name} est Confuse (PILE) et s'inflige 20 dégâts !`);
        this._handleActiveKO(who, oppWho);
        if (this.phase === 'ended') return { ok: true, ended: true };
        if (this.phase === 'choose_active') return { ok: true, needsPlayerChoice: true };
        this.endTurn();
        return { ok: true };
      }
      this.log(`💫 ${attacker.card.name} surmonte sa Confusion (FACE) !`);
    }

    // Résoudre les résultats des pièces
    let flips = coinResults;
    if (!flips || flips.length === 0) {
      if (atk.flipsCount === 'untilTails') {
        flips = [];
        let res = true;
        while (res && flips.length < 12) {
          res = Math.random() < 0.5;
          flips.push(res);
        }
      } else {
        const total = (atk.flipsCount || 1) + (side.bonusFlips || 0);
        flips = Array.from({ length: total }, () => Math.random() < 0.5);
      }
    }

    side.bonusFlips = 0;

    const headsCount = flips.filter(Boolean).length;
    const tailsCount = flips.length - headsCount;
    const allHeads = flips.length > 0 && headsCount === flips.length;
    const allTails = flips.length > 0 && headsCount === 0;
    const anyHeads = headsCount > 0;
    const anyTails = tailsCount > 0;

    let damage = 0;
    let succeeded = true;

    if (atk.flipsCount === 'untilTails') {
      damage = headsCount * (atk.damagePerHeads || 40);
      succeeded = headsCount > 0;
    } else if (atk.failOnAllTails && allTails) {
      damage = 0;
      succeeded = false;
    } else {
      damage = (atk.baseDamage || 0) + headsCount * (atk.damagePerHeads || 0);
      if (allHeads && atk.bonusOnAllHeads) {
        damage += atk.bonusOnAllHeads;
      }
      succeeded = true;
    }

    // Modificateurs de Talent & Bonus de Rareté (si l'attaque touche)
    if (succeeded && damage > 0) {
      damage += side.damageBuff;

      const tal = !attacker.talentBlocked ? attacker.card.talent : null;
      if (tal?.kind === 'fullHpDmgBoost' && attacker.hp === attacker.maxHp) {
        damage += tal.value || 10;
      } else if (tal?.kind === 'activeDmgBoost') {
        damage += tal.value || 10;
      } else if (tal?.kind === 'entryDmgBoost' && attacker.enteredActiveTurn === this.turnNumber) {
        damage += tal.value || 20;
      }

      const bon = attacker.card.rarityBonus;
      if (bon?.kind === 'underdogDmg') {
        const myUnits = 1 + side.bench.length;
        const oppUnits = (opp.active ? 1 : 0) + opp.bench.length;
        if (myUnits < oppUnits || side.points < opp.points) {
          damage += bon.value || 20;
        }
      }

      // Réduction de dégâts de l'équipe adverse (Talent teamDamageReduce sur le Banc adverse)
      const oppHasGuard = opp.bench.some(
        (u) => !u.talentBlocked && u.card.talent?.kind === 'teamDamageReduce'
      );
      if (oppHasGuard) {
        damage = Math.max(0, damage - 10);
      }
    }

    const hitWeakness = succeeded && damage > 0 && defender && defender.card.weakness === attacker.card.type;
    if (hitWeakness) {
      damage += 20;
    }

    const coinText = flips.map((f) => (f ? 'FACE' : 'PILE')).join(', ');

    if (defender && succeeded && damage > 0) {
      // Talent Endure (si K.O. -> lancer une pièce, si Face reste 10 PV)
      let finalHp = Math.max(0, defender.hp - damage);
      if (finalHp === 0 && !defender.talentBlocked && defender.card.talent?.kind === 'endureCoin') {
        if (Math.random() < 0.5) {
          finalHp = 10;
          this.log(`✨ Talent ${defender.card.talent.name} (FACE) : ${defender.card.name} survit avec 10 PV !`);
        }
      }
      defender.hp = finalHp;
      this.pushEvent({
        kind: 'damage',
        who: oppWho,
        targetUid: defender.uid,
        amount: damage,
        weakness: hitWeakness,
      });
      this.log(
        `🪙 ${attacker.card.name} — ${atk.name} (${coinText}) : ${damage} dégâts${hitWeakness ? ' (Faiblesse +20 !)' : ''} !`
      );

      // Talent Thorns (renvoie 10 dégâts à l'attaquante)
      if (!defender.talentBlocked && defender.card.talent?.kind === 'thorns') {
        const recoil = defender.card.talent.value || 10;
        attacker.hp = Math.max(0, attacker.hp - recoil);
        this.pushEvent({ kind: 'damage', who, targetUid: attacker.uid, amount: recoil, weakness: false });
        this.log(`✨ Talent ${defender.card.talent.name} : ${attacker.card.name} subit ${recoil} dégâts en retour !`);
      }

      // Bonus damagedDraw sur le défenseur
      if (defender.hp > 0 && defender.card.rarityBonus?.kind === 'damagedDraw') {
        this.drawCards(oppWho, 1);
      }
    } else {
      this.log(`🪙 ${attacker.card.name} — ${atk.name} (${coinText}) : échec (0 dégât) !`);
    }

    // Effets secondaires de l'attaque (fidèles au texte de la carte)
    if (succeeded) {
      if (anyHeads && atk.statusOnHeads && defender && defender.hp > 0) {
        this._applyStatus(defender, atk.statusOnHeads);
      }
      if (allTails && atk.statusOnTails && defender && defender.hp > 0) {
        this._applyStatus(defender, atk.statusOnTails);
      }
      if (allHeads && atk.statusOnAllHeads && defender && defender.hp > 0) {
        this._applyStatus(defender, atk.statusOnAllHeads);
      }
      if (anyHeads && atk.healOnHeads > 0) {
        const healed = Math.min(atk.healOnHeads, attacker.maxHp - attacker.hp);
        attacker.hp += healed;
        if (healed > 0) {
          this.pushEvent({ kind: 'heal', who, targetUid: attacker.uid, amount: healed });
          this.log(`💚 ${attacker.card.name} récupère ${healed} PV !`);
        }
      }
      if (allHeads && atk.healOnAllHeads > 0) {
        const healed = Math.min(atk.healOnAllHeads, attacker.maxHp - attacker.hp);
        attacker.hp += healed;
        if (healed > 0) {
          this.pushEvent({ kind: 'heal', who, targetUid: attacker.uid, amount: healed });
          this.log(`💚 ${attacker.card.name} récupère ${healed} PV !`);
        }
      }
      if (anyHeads && atk.drawOnHeads > 0) {
        const drawn = this.drawCards(who, atk.drawOnHeads);
        if (drawn.length > 0) this.log(`🃏 ${side.name} pioche ${drawn.length} carte(s) !`);
      }
      if (anyHeads && atk.blockTrainerOnHeads) {
        opp.trainerBlockedThisTurn = true;
        this.log(`🚫 ${opp.name} ne pourra pas jouer de carte Trainer au prochain tour !`);
      }
      if (anyHeads && atk.blockTalentOnHeads && defender) {
        defender.talentBlocked = true;
        this.log(`🚫 Le Talent de ${defender.card.name} est bloqué !`);
      }
      if (anyHeads && atk.switchSelfOnHeads && side.bench.length > 0) {
        const nextAct = side.bench.shift();
        nextAct.enteredActiveTurn = this.turnNumber;
        side.bench.push(attacker);
        side.active = nextAct;
        this.log(`🔄 ${attacker.card.name} s'échange avec ${nextAct.card.name} sur le Banc !`);
      }

      // Dégâts au Banc adverse
      const benchDmg =
        (anyHeads && atk.benchDamageOnHeads ? atk.benchDamageOnHeads : 0) +
        (allHeads && atk.benchDamageOnAllHeads ? atk.benchDamageOnAllHeads : 0);
      if (benchDmg > 0 && opp.bench.length > 0) {
        const targetBench = opp.bench[0];
        if (targetBench.card.rarityBonus?.kind !== 'benchShield') {
          targetBench.hp = Math.max(0, targetBench.hp - benchDmg);
          this.pushEvent({ kind: 'damage', who: oppWho, targetUid: targetBench.uid, amount: benchDmg, weakness: false });
          this.log(`💥 ${targetBench.card.name} (Banc) subit ${benchDmg} dégâts !`);
          if (targetBench.hp <= 0) {
            const pts = RARITY_META[targetBench.card.rarity]?.points || 1;
            side.points += pts;
            opp.discard.push(targetBench.card.id);
            opp.bench.shift();
            this.pushEvent({ kind: 'ko', who: oppWho, name: targetBench.card.name, points: pts });
            this.log(`💥 ${targetBench.card.name} (Banc) est K.O. ! +${pts} Pt pour ${side.name} !`);
            if (this._checkWinByPoints()) return { ok: true, ended: true };
          }
        }
      }

      // Bonus R/SR/SSR déclenchés sur Face
      const bon = attacker.card.rarityBonus;
      if (anyHeads && bon?.kind === 'headsChipBench' && opp.bench.length > 0) {
        const tb = opp.bench[0];
        if (tb.card.rarityBonus?.kind !== 'benchShield') {
          tb.hp = Math.max(10, tb.hp - 10);
          this.pushEvent({ kind: 'damage', who: oppWho, targetUid: tb.uid, amount: 10, weakness: false });
        }
      } else if (anyHeads && bon?.kind === 'bonusBlockTrainer') {
        opp.trainerBlockedThisTurn = true;
      }
    }

    // Contrecoups sur Pile (même si l'attaque a touché avec 1 Face + 1 Pile)
    if (anyTails && atk.selfDamageOnAnyTails > 0) {
      attacker.hp = Math.max(0, attacker.hp - atk.selfDamageOnAnyTails);
      this.pushEvent({ kind: 'damage', who, targetUid: attacker.uid, amount: atk.selfDamageOnAnyTails, weakness: false });
      this.log(`💢 ${attacker.card.name} subit ${atk.selfDamageOnAnyTails} dégâts de recul !`);
    }
    if (anyTails && atk.discardOnAnyTails && side.hand.length > 0) {
      const disc = side.hand.pop();
      side.discard.push(disc);
      this.log(`🗑️ ${side.name} défausse 1 carte de sa main.`);
    }
    if (anyTails && atk.lockAttackOnAnyTails) {
      attacker.attackLocked = true;
      this.log(`🔒 ${attacker.card.name} ne pourra pas attaquer au prochain tour.`);
    }

    this._handleActiveKO(oppWho, who);
    if (this.phase === 'ended') return { ok: true, ended: true };

    this._handleActiveKO(who, oppWho);
    if (this.phase === 'ended') return { ok: true, ended: true };

    if (this.phase === 'choose_active') {
      return { ok: true, needsPlayerChoice: true };
    }

    this.endTurn();
    return { ok: true };
  }

  _handleActiveKO(victimWho, scorerWho) {
    if (this.phase === 'ended') return;
    const victim = this.getSide(victimWho);
    const scorer = this.getSide(scorerWho);
    if (!victim.active || victim.active.hp > 0) return;

    const fallen = victim.active;
    const pts = RARITY_META[fallen.card.rarity]?.points || 1;
    scorer.points += pts;
    victim.discard.push(fallen.card.id);
    victim.active = null;

    this.pushEvent({ kind: 'ko', who: victimWho, name: fallen.card.name, points: pts });
    this.log(`💥 ${fallen.card.name} est K.O. ! +${pts} Point(s) pour ${scorer.name} !`);

    // Bonus K.O. pioche 2 cartes
    if (fallen.card.rarityBonus?.kind === 'koDraw') {
      this.drawCards(victimWho, fallen.card.rarityBonus.value || 2);
      this.log(`🃏 Bonus ${fallen.card.name} : ${victim.name} pioche 2 cartes !`);
    }

    if (this._checkWinByPoints()) return;

    if (victim.bench.length === 0) {
      this.phase = 'ended';
      this.winner = scorerWho;
      this.winReason = `${victim.name} n’a plus aucune Uma Musume sur le terrain !`;
      this.log(`🏆 Victoire de ${scorer.name} !`);
      return;
    }

    if (victimWho === 'ai') {
      victim.bench.sort((a, b) => b.hp - a.hp);
      victim.active = victim.bench.shift();
      this.log(`${victim.name} envoie ${victim.active.card.name} en Poste Actif.`);
    } else {
      this.phase = 'choose_active';
      this.log('Choisissez une Uma Musume de votre Banc pour prendre le Poste Actif.');
    }
  }

  _checkWinByPoints() {
    if (this.player.points >= 3) {
      this.phase = 'ended';
      this.winner = 'player';
      this.winReason = 'Vous avez atteint 3 Points en premier !';
      this.log('🏆 VICTOIRE ! Vous remportez la course avec 3 Points !');
      return true;
    }
    if (this.ai.points >= 3) {
      this.phase = 'ended';
      this.winner = 'ai';
      this.winReason = `${this.ai.name} a atteint 3 Points.`;
      this.log(`Défaite… ${this.ai.name} remporte la course.`);
      return true;
    }
    return false;
  }

  promoteBenchToActive(benchIndex) {
    if (this.phase !== 'choose_active') return { ok: false };
    const chosen = this.player.bench.splice(benchIndex, 1)[0];
    if (!chosen) return { ok: false };
    this.player.active = chosen;
    this.phase = 'playing';
    this.log(`${chosen.card.name} passe en Poste Actif !`);
    this.endTurn();
    return { ok: true };
  }

  endTurn() {
    if (this.phase !== 'playing') return;

    const current = this.getSide(this.activeTurn);
    if (current.active) {
      // Bonus de fin de tour (ex: endTurnHeal20, benchRegen, healSelfTurn)
      if (current.active.card.rarityBonus?.kind === 'endTurnHeal20' && current.bench.length >= 2) {
        const healed = Math.min(20, current.active.maxHp - current.active.hp);
        current.active.hp += healed;
        if (healed > 0) this.pushEvent({ kind: 'heal', who: this.activeTurn, targetUid: current.active.uid, amount: healed });
      }
      if (current.active.card.rarityBonus?.kind === 'benchRegen') {
        current.bench.forEach((b) => {
          const h = Math.min(10, b.maxHp - b.hp);
          b.hp += h;
          if (h > 0) this.pushEvent({ kind: 'heal', who: this.activeTurn, targetUid: b.uid, amount: h });
        });
      }
      if (!current.active.talentBlocked && current.active.card.talent?.kind === 'healSelfTurn' && current.active.hp < current.active.maxHp) {
        const h = Math.min(current.active.card.talent.value || 10, current.active.maxHp - current.active.hp);
        current.active.hp += h;
        if (h > 0) this.pushEvent({ kind: 'heal', who: this.activeTurn, targetUid: current.active.uid, amount: h });
      }
      if (current.active.paralyzed) current.active.paralyzed = false;
      if (current.active.attackLocked) current.active.attackLocked = false;
      if (current.active.talentBlocked) current.active.talentBlocked = false;
    }
    current.damageBuff = 0;
    current.bonusFlips = 0;
    current.easyRetreatThisTurn = false;
    current.trainerBlockedThisTurn = false;

    this.activeTurn = this.activeTurn === 'player' ? 'ai' : 'player';
    if (this.activeTurn === 'player') {
      this.turnNumber += 1;
    }

    const next = this.getSide(this.activeTurn);
    next.supportPlayedThisTurn = false;
    next.retreatAttemptedThisTurn = false;
    next.easyRetreatThisTurn = false;
    next.damageBuff = 0;
    next.bonusFlips = 0;

    // Test de réveil si Endormie au début du tour
    if (next.active && next.active.asleep) {
      if (Math.random() < 0.5) {
        next.active.asleep = false;
        this.log(`☀️ ${next.active.card.name} se réveille (FACE) !`);
      } else {
        this.log(`💤 ${next.active.card.name} reste Endormie (PILE) !`);
      }
    }

    this.drawCards(this.activeTurn, 1);

    this.pushEvent({ kind: 'turn', activeTurn: this.activeTurn, turnNumber: this.turnNumber });
    this.log(`--- Tour ${this.turnNumber} : ${next.name} ---`);
  }

  /**
   * IA adaptée au système 100 % Lancer de Pièce :
   * - Complète son Banc
   * - Joue une carte Support pertinente
   * - Tente une retraite si PV critiques et difficulté faible/normale
   * - Sélectionne l'attaque optimale selon probabilité de K.O. & dégâts espérés
   */
  computeAiTurnActions() {
    const actions = [];
    if (this.phase !== 'playing' || this.activeTurn !== 'ai') return actions;

    // 1. Poser des Uma sur le Banc
    const benchSlotsFree = 3 - this.ai.bench.length;
    let added = 0;
    this.ai.hand.forEach((id) => {
      if (added < benchSlotsFree && CARD_BY_ID[id]?.type !== 'Support') {
        actions.push({ type: 'bench', cardId: id });
        added += 1;
      }
    });

    // 2. Jouer une carte Support si pertinent
    const active = this.ai.active;
    const isCriticalHp = active && active.hp <= Math.round(active.maxHp * 0.35);
    const supportId = this.ai.hand.find((id) => {
      const c = CARD_BY_ID[id];
      if (!c || c.type !== 'Support') return false;
      const kind = c.supportAction?.kind;
      if (kind === 'healAll') {
        return [this.ai.active, ...this.ai.bench].filter(Boolean).some((u) => u.hp < u.maxHp);
      }
      if (kind === 'retreatBoost' || kind === 'retreatAndHeal') {
        return isCriticalHp && this.ai.bench.length > 0;
      }
      return true;
    });
    if (supportId) {
      actions.push({ type: 'support', cardId: supportId });
    }

    // 3. Tenter une retraite si PV critiques, Banc plus sain et difficulté Facile ou Normale
    if (isCriticalHp && !active.paralyzed && this.ai.bench.length > 0) {
      let bestBenchIdx = -1;
      let bestHp = active.hp + 20;
      this.ai.bench.forEach((u, i) => {
        if (u.hp > bestHp) {
          bestHp = u.hp;
          bestBenchIdx = i;
        }
      });

      const diff = active.card.retreatDifficulty || 'Normale';
      if (bestBenchIdx !== -1 && (diff === 'Facile' || diff === 'Normale')) {
        actions.push({ type: 'retreat', benchIndex: bestBenchIdx });
      }
    }

    // 4. Choisir la meilleure attaque
    actions.push({ type: 'tryAttack' });
    return actions;
  }

  /**
   * Choisit l'indice d'attaque optimal pour l'IA en évaluant probabilités & PV adverses
   */
  pickBestAiAttackIndex() {
    if (!this.ai.active || this.ai.active.paralyzed || this.ai.active.asleep || this.ai.active.attackLocked) return -1;
    const attacks = this.ai.active.card.attacks || [];
    if (attacks.length === 0) return -1;

    let bestIdx = 0;
    let bestScore = -1;
    const defender = this.player.active;

    attacks.forEach((atk, idx) => {
      const odds = evaluateAttackOdds(atk, defender, this.ai.active.card.type);
      // Si l'adversaire a peu de PV, privilégie fortement la probabilité de K.O. / sûreté
      const score = odds.koChance * 85 + odds.expectedDmg + odds.successProb * 20;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    });

    return bestIdx;
  }
}

  Object.assign(ns, { evaluateAttackOdds, BattleEngine });
})(window.UmaTCG = window.UmaTCG || {});
