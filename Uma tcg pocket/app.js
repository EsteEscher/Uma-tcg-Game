/**
 * Point d'entrée principal de Uma Musume TCG Pocket
 * Gère la navigation entre les 4 onglets (Boosters, Collection, Decks, Combat)
 * et synchronise l'en-tête avec la sauvegarde localStorage.
 */

import { CARDS } from './data/cards.js';
import { soundEngine } from './engine/audio.js';
import { storage } from './engine/storage.js';
import { PackView } from './components/packView.js';
import { CollectionView } from './components/collectionView.js';
import { DeckView } from './components/deckView.js';
import { BattleView } from './components/battleView.js';

const mainEl = document.getElementById('app-main');
const shellEl = document.getElementById('phone-shell');
const navButtons = Array.from(document.querySelectorAll('.nav-tab'));
const dexCountEl = document.getElementById('header-dex-count');
const muteBtn = document.getElementById('btn-mute');

let activeTab = 'boosters';
let toastTimer = null;

function showToast(message) {
  const existing = shellEl.querySelector('.toast-banner');
  if (existing) existing.remove();
  if (toastTimer) clearTimeout(toastTimer);

  const toast = document.createElement('div');
  toast.className = 'toast-banner';
  toast.textContent = message;
  shellEl.appendChild(toast);

  toastTimer = setTimeout(() => {
    toast.remove();
  }, 2400);
}

function updateHeader() {
  const unique = storage.getUniqueOwnedCount();
  if (dexCountEl) {
    dexCountEl.textContent = `📖 ${unique}/${CARDS.length}`;
  }
  const muted = storage.getState().muted;
  soundEngine.setMuted(muted);
  if (muteBtn) {
    muteBtn.textContent = muted ? '🔇' : '🔊';
    muteBtn.title = muted ? 'Activer le son' : 'Couper le son';
  }
}

const views = {
  boosters: new PackView(mainEl, {
    onToast: showToast,
    onCollectionChange: updateHeader,
  }),
  collection: new CollectionView(mainEl),
  decks: new DeckView(mainEl, {
    onToast: showToast,
    onGoBattle: () => switchTab('combat'),
  }),
  combat: new BattleView(mainEl, {
    onToast: showToast,
    onGoDeck: () => switchTab('decks'),
    onGoPacks: () => switchTab('boosters'),
  }),
};

function switchTab(tabName) {
  if (!views[tabName]) return;
  activeTab = tabName;

  navButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });

  mainEl.scrollTop = 0;
  views[tabName].render();
}

navButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    if (tab !== activeTab) {
      soundEngine.playClick();
      switchTab(tab);
    }
  });
});

if (muteBtn) {
  muteBtn.addEventListener('click', () => {
    const nextMuted = !storage.getState().muted;
    storage.setMuted(nextMuted);
    updateHeader();
    if (!nextMuted) soundEngine.playSoftPop();
    showToast(nextMuted ? 'Son désactivé' : 'Son activé');
  });
}

storage.subscribe(updateHeader);
updateHeader();
switchTab('boosters');
