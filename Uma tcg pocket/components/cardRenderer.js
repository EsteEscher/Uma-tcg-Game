/**
 * Composant de rendu de Carte TCG Uma Musume :
 * - Parallaxe & inclinaison 3D au survol / toucher
 * - Shaders holographiques (★ et ★★)
 * - Support natif des cartes complètes de `UMA (copie)` (miniatures rapides en grille, HD en inspection/pack)
 * - Modal d'inspection détaillée avec stats de combat
 */

((ns) => {
  const { RARITY_META, RETREAT_RULES, TYPE_META, soundEngine } = ns;

  function formatAttackFlipBadge(atk) {
  if (atk.flipsCount === 'untilTails') return '🪙 ∞';
  return `🪙 ×${atk.flipsCount || 1}`;
}

function formatAttackPowerLabel(atk) {
  if (atk.flipsCount === 'untilTails') return `${atk.damagePerHeads}×`;
  if (atk.baseDamage > 0) return `${atk.baseDamage}${atk.damageSuffix || ''}`;
  if ((atk.damagePerHeads || 0) > 0) return `${atk.damagePerHeads}×`;
  return '—';
}

function buildPlaceholderSvg(card) {
  const ph = card.imagePlaceholder || {};
  const motif = ph.motif || 'starburst';
  const accent = ph.accent || '#ffffff';
  const silColor = ph.silhouetteColor || '#1e293b';

  let patternMarkup = '';
  if (motif === 'speedlines') {
    patternMarkup = `
      <g stroke="${accent}" stroke-opacity="0.28" stroke-width="2">
        <line x1="-10" y1="20" x2="170" y2="5" />
        <line x1="-10" y1="45" x2="170" y2="30" />
        <line x1="-10" y1="75" x2="170" y2="60" />
        <line x1="-10" y1="100" x2="170" y2="85" />
      </g>`;
  } else if (motif === 'turf') {
    patternMarkup = `
      <path d="M0 95 Q45 75 90 95 T180 95 L180 120 L0 120 Z" fill="${accent}" fill-opacity="0.24" />
      <circle cx="132" cy="24" r="18" fill="${accent}" fill-opacity="0.22" />`;
  } else if (motif === 'crown') {
    patternMarkup = `
      <polygon points="80,14 94,40 122,22 112,56 48,56 38,22 66,40" fill="${accent}" fill-opacity="0.25" />`;
  } else {
    patternMarkup = `
      <circle cx="80" cy="56" r="36" fill="none" stroke="${accent}" stroke-opacity="0.28" stroke-width="2" stroke-dasharray="6 4" />
      <circle cx="80" cy="56" r="52" fill="none" stroke="${accent}" stroke-opacity="0.16" stroke-width="1.5" />`;
  }

  return `
    <svg class="tcg-art-svg" viewBox="0 0 160 112" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      ${patternMarkup}
      <g transform="translate(80, 62)" fill="${silColor}" fill-opacity="0.22">
        <ellipse cx="0" cy="26" rx="34" ry="22" />
        <circle cx="0" cy="-4" r="18" />
        <path d="M-15,-16 L-22,-42 L-4,-22 Z" />
        <path d="M15,-16 L22,-42 L4,-22 Z" />
      </g>
    </svg>`;
}

function attach3DTilt(cardEl) {
  const maxTilt = 13;

  const updateTilt = (clientX, clientY) => {
    const rect = cardEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const ry = (px - 0.5) * 2 * maxTilt;
    const rx = -(py - 0.5) * 2 * maxTilt;
    const sx = -(px - 0.5) * 18;
    const sy = -(py - 0.5) * 18;

    cardEl.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    cardEl.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    cardEl.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    cardEl.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
    cardEl.style.setProperty('--bgx', `${(px * 100).toFixed(1)}%`);
    cardEl.style.setProperty('--bgy', `${(py * 100).toFixed(1)}%`);
    cardEl.style.setProperty('--sx', `${sx.toFixed(1)}px`);
    cardEl.style.setProperty('--sy', `${sy.toFixed(1)}px`);
    cardEl.classList.add('is-tilting');
  };

  const resetTilt = () => {
    cardEl.style.setProperty('--rx', '0deg');
    cardEl.style.setProperty('--ry', '0deg');
    cardEl.style.setProperty('--mx', '50%');
    cardEl.style.setProperty('--my', '50%');
    cardEl.style.setProperty('--bgx', '50%');
    cardEl.style.setProperty('--bgy', '50%');
    cardEl.style.setProperty('--sx', '0px');
    cardEl.style.setProperty('--sy', '8px');
    cardEl.classList.remove('is-tilting');
  };

  cardEl.addEventListener('pointermove', (e) => {
    updateTilt(e.clientX, e.clientY);
  });
  cardEl.addEventListener('pointerleave', resetTilt);
  cardEl.addEventListener('pointercancel', resetTilt);
}

function createCardElement(card, options = {}) {
  const { size = 'md', unowned = false, tilt = true, onClick = null } = options;

  const wrap = document.createElement('div');
  wrap.className = 'tcg-card-wrap';

  const cardEl = document.createElement('div');
  const rarityMeta = RARITY_META[card.rarity] || RARITY_META.Common;
  const typeMeta = TYPE_META[card.type] || TYPE_META.Vitesse;

  if (unowned) {
    cardEl.className = `tcg-card size-${size} unowned`;
    cardEl.innerHTML = `
      <div class="tcg-unowned-inner">
        <div class="tcg-silhouette-horse">🐴</div>
        <div class="tcg-unowned-num">#${card.code || card.number}</div>
        <div class="tcg-unowned-label">${card.name}</div>
      </div>
    `;
    wrap.appendChild(cardEl);
    return wrap;
  }

  // Mode Carte Complète (visuels issus de UMA (copie))
  if (card.isFullCardArt) {
    cardEl.className = `tcg-card size-${size} full-art-card ${rarityMeta.badgeClass}`;
    const src = size === 'sm' && card.thumbPath ? card.thumbPath : card.imagePath;

    cardEl.innerHTML = `
      <div class="tcg-full-fallback" style="background:${typeMeta.gradient}">
        <span style="font-size:24px;">${typeMeta.icon}</span>
        <span style="font-size:11px;margin-top:4px;">${card.name}</span>
      </div>
      <img class="tcg-full-img" src="${src}" alt="${card.name} #${card.code}" loading="lazy" decoding="async" onerror="this.style.display='none'">
      ${rarityMeta.isEx ? `<div class="tcg-ex-tag">EX · 2 PTS</div>` : ''}
      <div class="tcg-foil-layer"></div>
      <div class="tcg-sparkle-layer"></div>
      <div class="tcg-glare-layer"></div>
    `;

    if (tilt) attach3DTilt(cardEl);
    if (onClick) cardEl.addEventListener('click', () => onClick(card, cardEl));

    wrap.appendChild(cardEl);
    return wrap;
  }

  // Mode Carte Vectorielle / Template (fallback si ajout manuel sans cadre)
  cardEl.className = `tcg-card size-${size} ${rarityMeta.badgeClass}`;
  cardEl.style.setProperty('--card-accent', typeMeta.color);

  const isSupport = card.type === 'Support';
  const hpOrSupHtml = isSupport
    ? `<span style="font-size:9px;font-weight:900;color:#a16207;background:#fef08a;padding:1px 5px;border-radius:99px;">SUPPORT</span>`
    : `<span class="tcg-card-hp">${card.hp} <span style="font-size:8px">PV</span></span>`;

  const attacksHtml = isSupport
    ? `<div class="tcg-support-box">${card.supportEffect}</div>`
    : card.attacks
        .map((atk) => {
          return `
            <div class="tcg-atk-block">
              <div class="tcg-atk-row">
                <div class="tcg-atk-left">
                  <span class="coin-flip-chip">${formatAttackFlipBadge(atk)}</span>
                  <span class="tcg-atk-name">${atk.name}</span>
                </div>
                <span class="tcg-atk-dmg">${formatAttackPowerLabel(atk)}</span>
              </div>
              ${atk.effect ? `<div class="tcg-atk-effect">${atk.effect}</div>` : ''}
            </div>
          `;
        })
        .join('');

  const weakMeta = card.weakness ? TYPE_META[card.weakness] : null;
  const retreatMeta = RETREAT_RULES[card.retreatDifficulty || 'Normale'];
  const footLeft = isSupport
    ? `<span>Entraînement</span>`
    : `<span>Faib: ${weakMeta ? weakMeta.icon : '—'} · Ret: ${retreatMeta.label}</span>`;

  cardEl.innerHTML = `
    <div class="tcg-foil-layer"></div>
    <div class="tcg-glare-layer"></div>
    <div class="tcg-card-head">
      <div style="display:flex;align-items:center;gap:4px;min-width:0;">
        <span class="type-dot" style="background:${typeMeta.color}" title="${typeMeta.label}">${typeMeta.icon}</span>
        <span class="tcg-card-name">${card.name}</span>
      </div>
      ${hpOrSupHtml}
    </div>
    <div class="tcg-art-box" style="background:${card.imagePlaceholder?.gradient || typeMeta.gradient}">
      ${buildPlaceholderSvg(card)}
      <img class="tcg-art-img" src="${card.imagePath}" alt="${card.name}" loading="lazy" onerror="this.style.display='none'">
      ${rarityMeta.isEx ? `<div class="tcg-ex-tag">EX · 2 PTS</div>` : ''}
      <div class="tcg-emblem-float">${card.imagePlaceholder?.emblem || typeMeta.icon}</div>
    </div>
    <div class="tcg-card-body">
      ${attacksHtml}
    </div>
    <div class="tcg-card-foot">
      ${footLeft}
      <span class="rarity-pill ${rarityMeta.badgeClass}">${rarityMeta.symbol}</span>
    </div>
  `;

  if (tilt) attach3DTilt(cardEl);
  if (onClick) cardEl.addEventListener('click', () => onClick(card, cardEl));

  wrap.appendChild(cardEl);
  return wrap;
}

function openCardModal(card, ownedCount = 0) {
  soundEngine.playSoftPop();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const modal = document.createElement('div');
  modal.className = 'modal-card is-card-inspect';

  const layout = document.createElement('div');
  layout.className = 'card-inspect-modal';

  const cardNode = createCardElement(card, { size: 'lg', tilt: true });
  cardNode.style.display = 'flex';
  cardNode.style.justifyContent = 'center';
  cardNode.style.flexShrink = '0';

  const rarityMeta = RARITY_META[card.rarity] || RARITY_META.Common;
  const typeMeta = TYPE_META[card.type] || TYPE_META.Vitesse;
  const isSupport = card.type === 'Support';
  const retreatMeta = RETREAT_RULES[card.retreatDifficulty || 'Normale'];

  const talentHtml =
    !isSupport && card.talent
      ? `<div class="inspect-talent-box">
           <div class="inspect-talent-title">✨ Talent : ${card.talent.name}</div>
           <div class="inspect-talent-desc">${card.talent.text}</div>
         </div>`
      : '';

  const bonusHtml =
    !isSupport && card.rarityBonus
      ? `<div class="inspect-bonus-box">
           <span class="inspect-bonus-label">${card.rarityBonus.label} :</span> ${card.rarityBonus.text}
         </div>`
      : '';

  const combatStatsHtml = isSupport
    ? `<div style="font-size:12px;background:#fef9c3;color:#713f12;padding:9px 12px;border-radius:12px;font-weight:700;border:1px solid #fde047;line-height:1.45;">
         🎓 Effet Trainer : ${card.supportEffect}
       </div>`
    : `<div class="inspect-stats-card">
         <div class="inspect-stats-head">
           <span class="inspect-hp-pill">${card.hp} PV</span>
           <span>Faib: ${TYPE_META[card.weakness]?.icon || ''} +20</span>
           <span style="color:${retreatMeta.badgeColor};background:${retreatMeta.badgeBg};padding:2px 7px;border-radius:99px;">Retraite ${card.retreatCost || 1} (${retreatMeta.label})</span>
         </div>
         ${talentHtml}
         <div class="inspect-attacks-list">
           ${card.attacks
             .map(
               (a) =>
                 `<div class="inspect-atk-item">
                    <div class="inspect-atk-top">
                      <span><span class="coin-flip-chip">${formatAttackFlipBadge(a)}</span> <strong>${a.name}</strong></span>
                      <span class="inspect-atk-dmg">${formatAttackPowerLabel(a)}</span>
                    </div>
                    ${a.effect ? `<div class="inspect-atk-desc">${a.effect}</div>` : ''}
                  </div>`
             )
             .join('')}
         </div>
         ${bonusHtml}
       </div>`;

  const info = document.createElement('div');
  info.className = 'card-inspect-details';
  info.innerHTML = `
    <div style="font-size:13px;font-weight:900;color:${typeMeta.color};">
      ${typeMeta.icon} ${typeMeta.label} · ${rarityMeta.label} (${rarityMeta.symbol}) · #${card.number}
    </div>
    <div style="font-size:19px;font-weight:900;color:var(--ink-900);margin-top:-4px;">
      ${card.name}
    </div>
    ${combatStatsHtml}
    <div style="font-size:11.5px;font-weight:700;color:#475569;background:#f1f5f9;padding:7px 11px;border-radius:10px;width:100%;">
      Possédée : <strong>×${ownedCount}</strong>${rarityMeta.isEx ? ' · <strong style="color:#d97706;">Carte EX (2 Pts)</strong>' : ''}
    </div>
  `;

  const closeBtn = document.createElement('button');
  closeBtn.className = 'btn btn-ghost btn-sm';
  closeBtn.textContent = 'Fermer';
  closeBtn.addEventListener('click', () => {
    soundEngine.playClick();
    backdrop.remove();
  });

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.remove();
  });

  info.appendChild(closeBtn);
  layout.appendChild(cardNode);
  layout.appendChild(info);
  modal.appendChild(layout);
  backdrop.appendChild(modal);

  const host = document.querySelector('.phone-shell') || document.body;
  host.appendChild(backdrop);
}

  Object.assign(ns, {
    formatAttackFlipBadge,
    formatAttackPowerLabel,
    attach3DTilt,
    createCardElement,
    openCardModal,
  });
})(window.UmaTCG = window.UmaTCG || {});
