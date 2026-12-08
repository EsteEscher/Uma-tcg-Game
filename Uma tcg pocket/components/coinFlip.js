/**
 * Module Visuel 3D de Lancer de Pièce (`coinFlip.js`)
 * - Face = Fer à cheval doré (réussite)
 * - Pile = Carotte (échec / fin de série)
 * - Supporte les lancers fixes (1, 2, 3...) et le mode séquentiel `untilTails` (jusqu'à Pile)
 */

((ns) => {
  const { soundEngine } = ns;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createCoinMarkup() {
  return `
    <div class="coin-3d">
      <div class="coin-face heads">
        <svg class="coin-horseshoe-svg" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M18 14 C12 24, 12 46, 32 52 C52 46, 52 24, 46 14"
                fill="none" stroke="#78350f" stroke-width="9" stroke-linecap="round"/>
          <path d="M18 14 C12 24, 12 46, 32 52 C52 46, 52 24, 46 14"
                fill="none" stroke="#fef08a" stroke-width="4.5" stroke-linecap="round"/>
          <circle cx="19" cy="24" r="1.8" fill="#78350f"/>
          <circle cx="19" cy="36" r="1.8" fill="#78350f"/>
          <circle cx="45" cy="24" r="1.8" fill="#78350f"/>
          <circle cx="45" cy="36" r="1.8" fill="#78350f"/>
        </svg>
        <span class="coin-label">FACE</span>
      </div>
      <div class="coin-face tails">
        <span class="coin-carrot">🥕</span>
        <span class="coin-label">PILE</span>
      </div>
    </div>
  `;
}

/**
 * Affiche l'animation 3D centrale de lancer de pièce.
 * @param {object} opts
 * @param {string} opts.title - Libellé de l'action (ex: "Special Week — Rêve du Japon")
 * @param {string} opts.subtitle - Détail de la condition (ex: "2 pièces · 2 Face requises")
 * @param {'fixed'|'untilTails'} opts.mode
 * @param {number} opts.count - Nombre de pièces si mode === 'fixed'
 * @returns {Promise<boolean[]>} Tableau des résultats (true = FACE, false = PILE)
 */
async function launchCoinFlip({ title, subtitle = '', mode = 'fixed', count = 1 }) {
  const host = document.querySelector('.phone-shell') || document.body;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop coin-modal-backdrop';

  const panel = document.createElement('div');
  panel.className = 'modal-card coin-modal-card';
  panel.innerHTML = `
    <div class="coin-modal-badge">🪙 LANCER DE PIÈCE</div>
    <div class="coin-modal-title">${title}</div>
    ${subtitle ? `<div class="coin-modal-sub">${subtitle}</div>` : ''}
    <div class="coin-stage-row" id="coin-stage-row"></div>
    <div class="coin-history-pills" id="coin-history-pills"></div>
    <div class="coin-live-result" id="coin-live-result">Préparation…</div>
  `;

  backdrop.appendChild(panel);
  host.appendChild(backdrop);

  const stageRow = panel.querySelector('#coin-stage-row');
  const historyEl = panel.querySelector('#coin-history-pills');
  const liveResultEl = panel.querySelector('#coin-live-result');

  const results = [];

  if (mode === 'untilTails') {
    const stage = document.createElement('div');
    stage.className = 'coin-stage coin-stage-solo';
    stage.innerHTML = createCoinMarkup();
    stageRow.appendChild(stage);

    const coinEl = stage.querySelector('.coin-3d');
    let cumulativeRot = 0;
    let keepFlipping = true;

    while (keepFlipping && results.length < 10) {
      const isHeads = Math.random() < 0.5;
      results.push(isHeads);

      liveResultEl.textContent = `Lancer #${results.length}…`;
      liveResultEl.className = 'coin-live-result';
      soundEngine.playSingleCoinTick();

      // Calculer rotation cumulative pour retomber exactement sur 0 (Face) ou 180 (Pile) mod 360
      const baseTurns = 3 * 360;
      const targetMod = isHeads ? 0 : 180;
      const currentMod = cumulativeRot % 360;
      const delta = baseTurns + ((targetMod - currentMod + 360) % 360);
      cumulativeRot += delta;

      await sleep(30);
      coinEl.style.transition = 'transform 0.68s cubic-bezier(0.22, 1, 0.36, 1)';
      coinEl.style.transform = `rotateY(${cumulativeRot}deg) rotateX(16deg)`;

      await sleep(720);
      soundEngine.playCoinResult(isHeads);

      const pill = document.createElement('span');
      pill.className = `coin-res-pill ${isHeads ? 'is-heads' : 'is-tails'}`;
      pill.textContent = isHeads ? '🐎 FACE !' : '🥕 PILE !';
      historyEl.appendChild(pill);

      if (isHeads) {
        liveResultEl.textContent = `FACE ! Série : ${results.length}`;
        liveResultEl.className = 'coin-live-result heads';
        await sleep(380);
      } else {
        const headsCount = results.filter(Boolean).length;
        liveResultEl.textContent = `PILE ! Total : ${headsCount} Face`;
        liveResultEl.className = 'coin-live-result tails';
        keepFlipping = false;
      }
    }

    await sleep(620);
    backdrop.remove();
    return results;
  }

  // Mode 'fixed' : 1, 2, 3+ pièces
  const coinEls = [];
  for (let i = 0; i < count; i++) {
    const isHeads = Math.random() < 0.5;
    results.push(isHeads);

    const slot = document.createElement('div');
    slot.className = 'coin-slot';

    const stage = document.createElement('div');
    stage.className = 'coin-stage';
    stage.innerHTML = createCoinMarkup();

    const tag = document.createElement('div');
    tag.className = 'coin-slot-tag';
    tag.textContent = '…';

    slot.appendChild(stage);
    slot.appendChild(tag);
    stageRow.appendChild(slot);
    coinEls.push({ el: stage.querySelector('.coin-3d'), tag, isHeads });
  }

  liveResultEl.textContent = count > 1 ? `Lancement de ${count} pièces…` : 'Lancement de la pièce…';
  soundEngine.playCoinSpin();

  await sleep(40);
  coinEls.forEach((item, idx) => {
    const spins = 4 + (idx % 2);
    const deg = spins * 360 + (item.isHeads ? 0 : 180);
    item.el.style.transform = `rotateY(${deg}deg) rotateX(18deg)`;
  });

  await sleep(1050);

  const headsCount = results.filter(Boolean).length;
  soundEngine.playCoinResult(headsCount > 0);

  coinEls.forEach((item) => {
    item.tag.textContent = item.isHeads ? 'FACE !' : 'PILE !';
    item.tag.className = `coin-slot-tag ${item.isHeads ? 'is-heads' : 'is-tails'}`;
  });

  if (count === 1) {
    liveResultEl.textContent = headsCount === 1 ? 'FACE ! ✨' : 'PILE !';
  } else {
    liveResultEl.textContent = `${headsCount} FACE / ${count - headsCount} PILE !`;
  }
  liveResultEl.className = `coin-live-result ${headsCount > 0 ? 'heads' : 'tails'}`;

  await sleep(700);
  backdrop.remove();
  return results;
}

  Object.assign(ns, { launchCoinFlip });
})(window.UmaTCG = window.UmaTCG || {});
