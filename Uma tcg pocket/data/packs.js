/**
 * Configuration des Boosters et algorithme de tirage réaliste (5 cartes par booster)
 * Tirage sur l'ensemble des 534 cartes de l'extension Tracen Academy !
 */

((ns) => {
  const { CARDS, CARD_BY_ID } = ns;

  const PACKS = [
  {
    id: 'pack-tracen',
    name: 'Pack Tracen Academy',
    subtitle: 'Édition Départ · Vitesse & Cran',
    badge: 'Équilibré',
    description: 'Taux boostés pour les types Vitesse & Cran, Special Week, Silence Suzuka et Tokai Teio.',
    coverGradient: 'linear-gradient(155deg, #22c55e 0%, #0ea5e9 55%, #1d4ed8 100%)',
    foilAccent: '#fde047',
    emblem: '🏆',
    boostedTypes: ['Vitesse', 'Cran'],
    featuredIds: ['uma-30001', 'uma-30002', 'uma-30003', 'uma-30021'],
    ratesLabel: '★★ 4% · ★ 12% · ♦♦ 34% · ♦ 50%',
  },
  {
    id: 'pack-grandmasters',
    name: 'Pack Grandmasters',
    subtitle: 'Édition Légendes · Puissance & Endurance',
    badge: 'EX Boost',
    description: 'Taux boostés pour les types Puissance & Endurance, Oguri Cap, Kitasan Black et McQueen.',
    coverGradient: 'linear-gradient(155deg, #f59e0b 0%, #7c3aed 55%, #1e1b4b 100%)',
    foilAccent: '#facc15',
    emblem: '👑',
    boostedTypes: ['Puissance', 'Endurance'],
    featuredIds: ['uma-30024', 'uma-30028', 'uma-30022', 'uma-30207'],
    ratesLabel: '★★ 5% · ★ 13% · ♦♦ 32% · ♦ 50%',
  },
  {
    id: 'pack-tiara',
    name: 'Pack Triple Tiara',
    subtitle: 'Édition Tactique · Intelligence & Soutien',
    badge: 'Tactique',
    description: 'Taux boostés pour Intelligence & Support, Daiwa Scarlet, Symboli Rudolf et Gold Ship.',
    coverGradient: 'linear-gradient(155deg, #fb7185 0%, #e11d48 52%, #6d28d9 100%)',
    foilAccent: '#fbcfe8',
    emblem: '🌸',
    boostedTypes: ['Intelligence', 'Support'],
    featuredIds: ['uma-30004', 'uma-30047', 'uma-30037', 'uma-30023'],
    ratesLabel: '★★ 4% · ★ 14% · ♦♦ 34% · ♦ 48%',
  },
];

function pickWeighted(items) {
  const total = items.reduce((acc, item) => acc + item.weight, 0);
  let r = Math.random() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item.value;
  }
  return items[items.length - 1].value;
}

function pickCardOfRarity(rarity, pack) {
  const pool = CARDS.filter((c) => c.rarity === rarity);
  if (!pool.length) return CARDS[0];

  const featured = pack.featuredIds || [];
  const boosted = pack.boostedTypes || [];

  const weighted = pool.map((card) => {
    let w = 1.0;
    if (boosted.includes(card.type)) w *= 1.6;
    if (featured.includes(card.id)) w *= 3.0;
    return { value: card, weight: w };
  });
  return pickWeighted(weighted);
}

/**
 * Tire 5 cartes pour le booster choisi avec progression dramatique (carte 5 = vedette).
 */
function rollBoosterPack(packId) {
  const pack = PACKS.find((p) => p.id === packId) || PACKS[0];

  // Chance de "God Pack" très rare (1%) pour le frisson TCG Pocket
  if (Math.random() < 0.01) {
    return Array.from({ length: 5 }, () => {
      const rarity = Math.random() < 0.45 ? 'Illustration Rare' : 'Super Rare';
      return CARD_BY_ID[pickCardOfRarity(rarity, pack).id];
    });
  }

  const slot1to3Tables = [
    { value: 'Common', weight: 78 },
    { value: 'Rare', weight: 20 },
    { value: 'Super Rare', weight: 2 },
  ];

  const slot4Table =
    packId === 'pack-grandmasters'
      ? [
          { value: 'Common', weight: 32 },
          { value: 'Rare', weight: 50 },
          { value: 'Super Rare', weight: 14 },
          { value: 'Illustration Rare', weight: 4 },
        ]
      : [
          { value: 'Common', weight: 35 },
          { value: 'Rare', weight: 49 },
          { value: 'Super Rare', weight: 13 },
          { value: 'Illustration Rare', weight: 3 },
        ];

  const slot5Table =
    packId === 'pack-grandmasters'
      ? [
          { value: 'Rare', weight: 56 },
          { value: 'Super Rare', weight: 29 },
          { value: 'Illustration Rare', weight: 15 },
        ]
      : packId === 'pack-tiara'
        ? [
            { value: 'Rare', weight: 56 },
            { value: 'Super Rare', weight: 32 },
            { value: 'Illustration Rare', weight: 12 },
          ]
        : [
            { value: 'Rare', weight: 58 },
            { value: 'Super Rare', weight: 29 },
            { value: 'Illustration Rare', weight: 13 },
          ];

  return [
    pickCardOfRarity(pickWeighted(slot1to3Tables), pack),
    pickCardOfRarity(pickWeighted(slot1to3Tables), pack),
    pickCardOfRarity(pickWeighted(slot1to3Tables), pack),
    pickCardOfRarity(pickWeighted(slot4Table), pack),
    pickCardOfRarity(pickWeighted(slot5Table), pack),
  ];
}

  Object.assign(ns, { PACKS, rollBoosterPack });
})(window.UmaTCG = window.UmaTCG || {});
