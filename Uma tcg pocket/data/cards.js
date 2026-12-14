/**
 * Uma Musume TCG Pocket — Extension complète (534 cartes issues de `UMA (copie)`)
 * Règles 100 % Lancer de Pièce : aucune énergie requise !
 * - Attaques pilotées par `flipsCount`, `requiredHeads`, `baseDamage`, `damagePerHeads`, `onTailsEffect`
 * - Retraite pilotée par `retreatDifficulty` ('Facile' | 'Normale' | 'Difficile')
 */

((ns) => {
  const { RAW_CATALOG, PRINTED_CARD_DATA = {} } = ns;

  const TYPES = {
  VITESSE: 'Vitesse',
  ENDURANCE: 'Endurance',
  PUISSANCE: 'Puissance',
  CRAN: 'Cran',
  INTELLIGENCE: 'Intelligence',
  SUPPORT: 'Support',
};

const TYPE_META = {
  Vitesse: {
    label: 'Vitesse',
    short: 'VIT',
    color: '#0ea5e9',
    softBg: '#e0f2fe',
    gradient: 'linear-gradient(135deg, #38bdf8 0%, #0284c7 100%)',
    icon: '⚡',
  },
  Endurance: {
    label: 'Endurance',
    short: 'END',
    color: '#e11d48',
    softBg: '#ffe4e6',
    gradient: 'linear-gradient(135deg, #fb7185 0%, #e11d48 100%)',
    icon: '❤️',
  },
  Puissance: {
    label: 'Puissance',
    short: 'PUI',
    color: '#f97316',
    softBg: '#ffedd5',
    gradient: 'linear-gradient(135deg, #fb923c 0%, #ea580c 100%)',
    icon: '🔥',
  },
  Cran: {
    label: 'Cran',
    short: 'CRN',
    color: '#ec4899',
    softBg: '#fce7f3',
    gradient: 'linear-gradient(135deg, #f472b6 0%, #db2777 100%)',
    icon: '🌟',
  },
  Intelligence: {
    label: 'Intelligence',
    short: 'INT',
    color: '#10b981',
    softBg: '#d1fae5',
    gradient: 'linear-gradient(135deg, #34d399 0%, #059669 100%)',
    icon: '📘',
  },
  Support: {
    label: 'Support',
    short: 'SUP',
    color: '#eab308',
    softBg: '#fef9c3',
    gradient: 'linear-gradient(135deg, #facc15 0%, #ca8a04 100%)',
    icon: '🎓',
  },
};

const RARITY_META = {
  Common: {
    label: 'Common (R)',
    symbol: '♦',
    badgeClass: 'rarity-common',
    points: 1,
    isEx: false,
  },
  Rare: {
    label: 'Rare (SR)',
    symbol: '♦♦',
    badgeClass: 'rarity-rare',
    points: 1,
    isEx: false,
  },
  'Super Rare': {
    label: 'Super Rare (SSR)',
    symbol: '★',
    badgeClass: 'rarity-sr',
    points: 1,
    isEx: false,
  },
  'Illustration Rare': {
    label: 'Illustration Rare (SSR EX)',
    symbol: '★★',
    badgeClass: 'rarity-ir',
    points: 2,
    isEx: true,
  },
};

const RETREAT_RULES = {
  Facile: {
    label: 'Facile',
    flipsCount: 1,
    requiredHeads: 1,
    short: '1 pièce (1 Face)',
    badgeColor: '#16a34a',
    badgeBg: '#dcfce7',
  },
  Normale: {
    label: 'Normale',
    flipsCount: 2,
    requiredHeads: 1,
    short: '2 pièces (1 Face)',
    badgeColor: '#d97706',
    badgeBg: '#fef3c7',
  },
  Difficile: {
    label: 'Difficile',
    flipsCount: 2,
    requiredHeads: 2,
    short: '2 pièces (2 Face)',
    badgeColor: '#dc2626',
    badgeBg: '#fee2e2',
  },
};

const WEAKNESS_CYCLE = {
  Vitesse: 'Puissance',
  Puissance: 'Intelligence',
  Intelligence: 'Cran',
  Cran: 'Endurance',
  Endurance: 'Vitesse',
};

const SKILL_NAMES = {
  Vitesse: {
    safe: ['Foulée Prudente', 'Départ Régulier', 'Virage Serré'],
    risky: ['Échappée Solitaire', 'Sprint Supersonique', 'Turbo Tracen'],
    burst: ['Rafale du Turf', 'Pas de Monarque', 'Accélération Triple'],
    endless: ['Horizon Sans Limite', 'Dernier Souffle Éclair'],
  },
  Endurance: {
    safe: ['Cadence Régulière', 'Foulée Royale', 'Souffle Calme'],
    risky: ['Tenno Sho Impérial', 'Assaut Stayer', 'Percée de Fond'],
    burst: ['Endurance Inépuisable', 'Rythme Matsuri', 'Relance Triple'],
    endless: ['Marathon Éternel', 'Dernier Souffle Stayer'],
  },
  Puissance: {
    safe: ['Charge Contrôlée', 'Impact de Sabots', 'Appui Ferme'],
    risky: ['Plein Gaz Derby', 'Ruée du Monstre Gris', 'Coup d’Éclat'],
    burst: ['Dropkick en Rafale', 'Tempête sur Piste', 'Triplé Puissant'],
    endless: ['Fureur Sans Fin', 'Dernier Souffle Cendré'],
  },
  Cran: {
    safe: ['Courage Posé', 'Volonté Calme', 'Sursaut Sûr'],
    risky: ['Flamme Héroïque', 'Défi du Peloton', 'Éclosion Bleue'],
    burst: ['Ténacité Triple', 'Cœur Battant', 'Courage en Rafale'],
    endless: ['Détermination Infinie', 'Dernier Souffle d’Acier'],
  },
  Intelligence: {
    safe: ['Lecture de Course', 'Placement Sûr', 'Analyse Rapide'],
    risky: ['Équation Parfaite', 'Décret de l’Empereur', 'Piège Tactique'],
    burst: ['Triple Calcul', 'Série Parfaite', 'Stratégie en Rafale'],
    endless: ['Théorème Infini', 'Dernier Souffle Tactique'],
  },
};

const SUPPORT_TEMPLATES = [
  {
    text: 'Lancez 1 pièce : si Face, piochez 3 cartes ; si Pile, piochez 1 carte.',
    action: { kind: 'coinDraw', headsCount: 3, tailsCount: 1 },
  },
  {
    text: 'Soigne 30 PV à toutes vos Uma Musume en jeu.',
    action: { kind: 'healAll', amount: 30 },
  },
  {
    text: 'Votre Uma Active obtient +1 pièce bonus sur sa prochaine attaque ce tour-ci.',
    action: { kind: 'bonusFlipBuff', count: 1 },
  },
  {
    text: 'Les attaques de votre Uma Active infligent +20 dégâts ce tour-ci (si elle réussit).',
    action: { kind: 'damageBuff', amount: 20 },
  },
  {
    text: 'Réduit la difficulté de retraite de votre Uma Active à Facile ce tour-ci.',
    action: { kind: 'retreatBoost' },
  },
];

// Cartes vedettes emblématiques (100% lancer de pièce)
const SIGNATURE_OVERRIDES = {
  'uma-30001': {
    // Special Week SSR
    rarity: 'Illustration Rare',
    hp: 140,
    retreatDifficulty: 'Facile',
    attacks: [
      {
        name: 'Pas du Japon',
        flipsCount: 1,
        requiredHeads: 1,
        baseDamage: 40,
        damagePerHeads: 0,
        onTailsEffect: { kind: 'reduced', damage: 15, label: 'Si Pile : 15 dégâts de grattage' },
        bonusEffect: { kind: 'healSelf', amount: 20 },
        effect: '1 pièce : Face = 40 dégâts + soin 20 PV (Pile = 15 dégâts).',
      },
      {
        name: 'Rêve du Japon',
        flipsCount: 3,
        requiredHeads: 0,
        baseDamage: 0,
        damagePerHeads: 40,
        onTailsEffect: { kind: 'none', damage: 0, label: '0 Face : 0 dégât' },
        effect: '3 pièces : inflige 40 dégâts × le nombre de Face.',
      },
    ],
  },
  'uma-30002': {
    // Silence Suzuka SSR
    rarity: 'Illustration Rare',
    hp: 130,
    retreatDifficulty: 'Facile',
    attacks: [
      {
        name: 'Élan Silencieux',
        flipsCount: 1,
        requiredHeads: 1,
        baseDamage: 45,
        damagePerHeads: 0,
        onTailsEffect: { kind: 'reduced', damage: 10, label: 'Si Pile : 10 dégâts' },
        effect: '1 pièce : Face = 45 dégâts (Pile = 10 dégâts de grattage).',
      },
      {
        name: 'Horizon Sans Limite',
        flipsCount: 'untilTails',
        requiredHeads: 0,
        baseDamage: 0,
        damagePerHeads: 40,
        onTailsEffect: { kind: 'none', damage: 0, label: 'S’arrête au premier Pile' },
        effect: 'Lancez jusqu’à faire Pile : 40 dégâts × Face consécutives !',
      },
    ],
  },
  'uma-30003': {
    // Tokai Teio SSR
    rarity: 'Illustration Rare',
    hp: 130,
    retreatDifficulty: 'Facile',
    attacks: [
      {
        name: 'Teio Step',
        flipsCount: 1,
        requiredHeads: 1,
        baseDamage: 35,
        damagePerHeads: 0,
        onTailsEffect: { kind: 'none', damage: 0, label: 'Si Pile : 0 dégât' },
        bonusEffect: { kind: 'paralyzeOnSuccess' },
        effect: '1 pièce : si Face, 35 dégâts et l’adversaire est Paralysée !',
      },
      {
        name: 'Couronne Invaincue',
        flipsCount: 2,
        requiredHeads: 2,
        baseDamage: 100,
        damagePerHeads: 0,
        onTailsEffect: { kind: 'none', damage: 0, label: 'Sinon : l’attaque échoue (0 dégât)' },
        effect: '2 pièces : si 2 Face, 100 dégâts ! Sinon 0 dégât.',
      },
    ],
  },
  'uma-30004': {
    // Gold Ship SSR
    rarity: 'Illustration Rare',
    hp: 140,
    retreatDifficulty: 'Difficile',
    attacks: [
      {
        name: 'Dropkick de Gold Ship',
        flipsCount: 3,
        requiredHeads: 0,
        baseDamage: 0,
        damagePerHeads: 35,
        onTailsEffect: { kind: 'none', damage: 0, label: '0 Face : 0 dégât' },
        effect: '3 pièces : inflige 35 dégâts × le nombre de Face !',
      },
      {
        name: 'Final Imprévisible',
        flipsCount: 2,
        requiredHeads: 2,
        baseDamage: 120,
        damagePerHeads: 0,
        onTailsEffect: { kind: 'fatigue', damage: 0, selfDamage: 20, label: 'Échec : 0 dégât et 20 dégâts de fatigue' },
        effect: '2 pièces : 2 Face = 120 dégâts ! Échec = 20 dégâts de fatigue.',
      },
    ],
  },
  'uma-30024': {
    // Oguri Cap SSR
    rarity: 'Illustration Rare',
    hp: 150,
    retreatDifficulty: 'Normale',
    attacks: [
      {
        name: 'Appétit de Championne',
        flipsCount: 1,
        requiredHeads: 1,
        baseDamage: 40,
        damagePerHeads: 0,
        onTailsEffect: { kind: 'reduced', damage: 20, label: 'Si Pile : 20 dégâts' },
        bonusEffect: { kind: 'healSelf', amount: 25 },
        effect: '1 pièce : Face = 40 dégâts + soin 25 PV (Pile = 20 dégâts).',
      },
      {
        name: 'Ruée du Monstre Gris',
        flipsCount: 'untilTails',
        requiredHeads: 0,
        baseDamage: 0,
        damagePerHeads: 40,
        onTailsEffect: { kind: 'none', damage: 0, label: 'S’arrête au premier Pile' },
        effect: 'Dernier Souffle : 40 dégâts × Face consécutives jusqu’à Pile !',
      },
    ],
  },
  'uma-30021': {
    // Tazuna Hayakawa SSR
    rarity: 'Super Rare',
    supportEffect: 'Lancez 1 pièce : si Face, piochez 4 cartes ; si Pile, piochez 2 cartes.',
    supportAction: { kind: 'coinDraw', headsCount: 4, tailsCount: 2 },
  },
  'uma-30207': {
    // Yayoi Akikawa SSR
    rarity: 'Super Rare',
    supportEffect: 'Réduit la difficulté de retraite à Facile et soigne 20 PV à votre Uma Active.',
    supportAction: { kind: 'retreatAndHeal', heal: 20 },
  },
};

const ICONIC_EX_CODES = new Set([
  '30001', '30002', '30003', '30004', '30005', '30006', '30007',
  '30022', '30023', '30024', '30028', '30037', '30047', '30090',
  '30147', '30178', '30186', '30242', '30246', '30266',
]);

function mapRarity(raw) {
  if (raw.tier === 'R') return 'Common';
  if (raw.tier === 'SR') return 'Rare';
  const codeNum = parseInt(raw.code, 10) || 0;
  if (raw.type !== 'Support' && (ICONIC_EX_CODES.has(raw.code) || codeNum % 7 === 0)) {
    return 'Illustration Rare';
  }
  return 'Super Rare';
}

function generateAttacksForCard(type, rarity, codeNum) {
  const names = SKILL_NAMES[type] || SKILL_NAMES.Vitesse;
  const scale = rarity === 'Common' ? 0 : rarity === 'Rare' ? 10 : rarity === 'Super Rare' ? 15 : 20;

  // Attaque 1 : Sûre / Prudente (1 pièce : Face gros dégâts, Pile grattage) ou Contrôle (paralyse)
  const atk1 =
    codeNum % 4 === 0
      ? {
          name: names.safe[codeNum % names.safe.length],
          flipsCount: 1,
          requiredHeads: 1,
          baseDamage: 30 + scale,
          damagePerHeads: 0,
          onTailsEffect: { kind: 'none', damage: 0, label: 'Si Pile : 0 dégât' },
          bonusEffect: { kind: 'paralyzeOnSuccess' },
          effect: `1 pièce : Face = ${30 + scale} dégâts + Paralysie (Pile = 0).`,
        }
      : {
          name: names.safe[codeNum % names.safe.length],
          flipsCount: 1,
          requiredHeads: 1,
          baseDamage: 35 + scale,
          damagePerHeads: 0,
          onTailsEffect: { kind: 'reduced', damage: 10, label: 'Si Pile : 10 dégâts de grattage' },
          effect: `1 pièce : Face = ${35 + scale} dégâts (Pile = 10 dégâts).`,
        };

  // Attaque 2 : Variété entre Risquée (2 Face = 85-110), Rafale (3 pièces × 30-35), ou Dernier Souffle (untilTails × 40)
  const variant = codeNum % 3;
  let atk2;
  if (variant === 0) {
    const dmg = 85 + scale;
    const isFatigue = codeNum % 2 === 0;
    atk2 = {
      name: names.risky[codeNum % names.risky.length],
      flipsCount: 2,
      requiredHeads: 2,
      baseDamage: dmg,
      damagePerHeads: 0,
      onTailsEffect: isFatigue
        ? { kind: 'fatigue', damage: 0, selfDamage: 15, label: 'Échec : 0 dégât et 15 fatigue' }
        : { kind: 'none', damage: 0, label: 'Échec : 0 dégât' },
      effect: `2 pièces : 2 Face = ${dmg} dégâts ! ${isFatigue ? 'Échec = 15 fatigue.' : 'Sinon 0.'}`,
    };
  } else if (variant === 1) {
    const perHeads = rarity === 'Common' ? 25 : rarity === 'Rare' ? 30 : 35;
    atk2 = {
      name: names.burst[codeNum % names.burst.length],
      flipsCount: 3,
      requiredHeads: 0,
      baseDamage: 0,
      damagePerHeads: perHeads,
      onTailsEffect: { kind: 'none', damage: 0, label: '0 Face : 0 dégât' },
      effect: `3 pièces : inflige ${perHeads} dégâts × le nombre de Face.`,
    };
  } else {
    const perHeads = rarity === 'Common' ? 30 : 40;
    atk2 = {
      name: names.endless[codeNum % names.endless.length],
      flipsCount: 'untilTails',
      requiredHeads: 0,
      baseDamage: 0,
      damagePerHeads: perHeads,
      onTailsEffect: { kind: 'none', damage: 0, label: 'S’arrête au premier Pile' },
      effect: `Dernier Souffle : ${perHeads} dégâts × Face consécutives jusqu’à Pile !`,
    };
  }

  return [atk1, atk2];
}

function mapRetreatCostToDifficulty(cost) {
  if (cost <= 1) return 'Facile';
  if (cost === 2) return 'Normale';
  return 'Difficile';
}

function buildCardFromCatalog(raw) {
  const codeNum = parseInt(raw.code, 10) || 1;
  const printed = PRINTED_CARD_DATA[raw.id] || null;
  const rarity = mapRarity(raw);
  const type = raw.type;
  const isSupport = type === 'Support' || Boolean(printed?.isTrainer);

  if (isSupport) {
    const sup = SUPPORT_TEMPLATES[codeNum % SUPPORT_TEMPLATES.length];
    return {
      id: raw.id,
      code: raw.code,
      number: raw.num,
      name: raw.name,
      tier: raw.tier,
      type: 'Support',
      rarity,
      hp: null,
      weakness: null,
      retreatCost: null,
      retreatDifficulty: null,
      talent: null,
      rarityBonus: null,
      attacks: [],
      supportEffect: printed?.supportEffect || sup.text,
      supportAction: printed?.supportAction || sup.action,
      imagePath: raw.imagePath,
      thumbPath: raw.thumbPath,
      portraitPath: `./assets/portraits/${raw.id}.jpg`,
      isFullCardArt: true,
      imagePlaceholder: { gradient: TYPE_META.Support.gradient, emblem: '🎓' },
      lore: `Carte Trainer Tracen Academy (#${raw.code} · ${raw.tier}).`,
    };
  }

  const defaultHp = raw.tier === 'R' ? 120 : raw.tier === 'SR' ? 150 : 180;
  const hp = printed?.hp || defaultHp;
  const weakness = WEAKNESS_CYCLE[type] || 'Puissance';
  const retreatCost = printed?.retreatCost || (raw.tier === 'R' ? 1 : 2);
  const retreatDifficulty = mapRetreatCostToDifficulty(retreatCost);

  const attacks =
    printed?.attacks && printed.attacks.length > 0
      ? printed.attacks
      : generateAttacksForCard(type, rarity, codeNum);

  return {
    id: raw.id,
    code: raw.code,
    number: raw.num,
    name: raw.name,
    tier: raw.tier,
    type,
    rarity,
    hp,
    weakness,
    retreatCost,
    retreatDifficulty,
    talent: printed?.talent || null,
    rarityBonus: printed?.rarityBonus || null,
    attacks,
    imagePath: raw.imagePath,
    thumbPath: raw.thumbPath,
    portraitPath: `./assets/portraits/${raw.id}.jpg`,
    isFullCardArt: true,
    imagePlaceholder: {
      gradient: TYPE_META[type]?.gradient || TYPE_META.Vitesse.gradient,
      emblem: TYPE_META[type]?.icon || '⚡',
    },
    lore: `Coureuse de l'Académie Tracen · Édition ${raw.tier} (#${raw.code}).`,
  };
}

const CARDS = RAW_CATALOG.map(buildCardFromCatalog);

const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

const DEFAULT_STARTER_DECK = [
  'uma-10001', 'uma-10001', // Special Week R x2
  'uma-10002', 'uma-10002', // Silence Suzuka R x2
  'uma-10003', 'uma-10003', // Tokai Teio R x2
  'uma-10005', 'uma-10005', // Oguri Cap R x2
  'uma-10007', 'uma-10007', // Vodka R x2
  'uma-10011', 'uma-10011', // El Condor Pasa R x2
  'uma-20047',              // Tokai Teio SR x1
  'uma-20033',              // El Condor Pasa SR x1
  'uma-10021', 'uma-10021', // Tazuna Hayakawa R x2
  'uma-10109', 'uma-10109', // Yayoi Akikawa R x2
  'uma-10022', 'uma-10022', // Aoi Kiryuin R x2
];

const STARTER_COLLECTION = {
  'uma-10001': 2,
  'uma-10002': 2,
  'uma-10003': 2,
  'uma-10005': 2,
  'uma-10007': 2,
  'uma-10011': 2,
  'uma-20047': 1,
  'uma-20033': 1,
  'uma-10021': 2,
  'uma-10109': 2,
  'uma-10022': 2,
};

const RIVAL_DECKS = [
  {
    id: 'rival-spica',
    name: 'Écurie Spica (IA)',
    subtitle: 'Vitesse & Cran',
    avatar: '⚡',
    cards: [
      'uma-30001', 'uma-30002', 'uma-30003',
      'uma-10001', 'uma-10001',
      'uma-10002', 'uma-10002',
      'uma-10003', 'uma-10003',
      'uma-20047', 'uma-20047',
      'uma-10020', 'uma-10020',
      'uma-10006',
      'uma-30021', 'uma-10021', 'uma-10021',
      'uma-10109', 'uma-10109',
      'uma-10022',
    ],
  },
  {
    id: 'rival-rigil',
    name: 'Écurie Rigil (IA)',
    subtitle: 'Puissance & Intelligence',
    avatar: '🔥',
    cards: [
      'uma-30024', 'uma-30037', 'uma-30004',
      'uma-10005', 'uma-10005',
      'uma-10007', 'uma-10007',
      'uma-10023', 'uma-10023',
      'uma-20012', 'uma-20012',
      'uma-10011', 'uma-10011',
      'uma-10015',
      'uma-30207', 'uma-10109', 'uma-10109',
      'uma-10021', 'uma-10021',
      'uma-30137',
    ],
  },
];

  Object.assign(ns, {
    TYPES,
    TYPE_META,
    RARITY_META,
    RETREAT_RULES,
    CARDS,
    CARD_BY_ID,
    DEFAULT_STARTER_DECK,
    STARTER_COLLECTION,
    RIVAL_DECKS,
  });
})(window.UmaTCG = window.UmaTCG || {});
