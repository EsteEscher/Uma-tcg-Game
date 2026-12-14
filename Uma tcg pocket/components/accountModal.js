/**
 * Modal de Gestion de Compte & Base de Données SQLite :
 * - Inscription (avec import optionnel de la collection locale)
 * - Connexion / Déconnexion
 * - Synchronisation automatique des cartes, decks et statistiques en BDD
 * - Classement des Dresseurs enregistrés
 */

((ns) => {
  const { CARDS, storage, soundEngine } = ns;

  function openAccountModal({ onToast, onAuthChange }) {
    soundEngine.playSoftPop();

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const modal = document.createElement('div');
    modal.className = 'modal-card account-modal-card';

    let mode = storage.isLoggedIn() ? 'profile' : 'login'; // 'login' | 'register' | 'profile' | 'leaderboard'

    const renderContent = async () => {
      modal.innerHTML = '';
      const user = storage.getUser();
      const isLoggedIn = storage.isLoggedIn();
      const serverOk = storage.serverAvailable;

      const header = document.createElement('div');
      header.className = 'account-modal-head';
      header.innerHTML = `
        <div>
          <div style="font-size:17px;font-weight:900;color:var(--ink-900);">
            ${isLoggedIn ? `👤 ${user.username}` : '🔐 Compte Tracen Academy'}
          </div>
          <div style="font-size:11px;font-weight:700;color:${serverOk ? '#15803d' : '#b45309'};margin-top:2px;">
            ${
              serverOk
                ? isLoggedIn
                  ? '☁️ Connecté · Base SQLite synchronisée'
                  : '🗄️ Base SQLite active · Connectez-vous pour sauvegarder'
                : '⚠️ Serveur BDD hors ligne (mode localStorage)'
            }
          </div>
        </div>
        <button class="icon-btn" id="acc-close-x" style="width:30px;height:30px;font-size:13px;">✕</button>
      `;
      modal.appendChild(header);

      // Onglets
      const tabs = document.createElement('div');
      tabs.className = 'account-tabs';
      const tabDefs = isLoggedIn
        ? [
            { id: 'profile', label: '🪪 Mon Profil' },
            { id: 'leaderboard', label: '🏆 Classement' },
          ]
        : [
            { id: 'login', label: '🔑 Connexion' },
            { id: 'register', label: '✨ Créer un compte' },
            { id: 'leaderboard', label: '🏆 Classement' },
          ];

      tabDefs.forEach((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `account-tab-btn ${mode === t.id ? 'active' : ''}`;
        b.textContent = t.label;
        b.addEventListener('click', () => {
          soundEngine.playSoftPop();
          mode = t.id;
          renderContent();
        });
        tabs.appendChild(b);
      });
      modal.appendChild(tabs);

      const body = document.createElement('div');
      body.className = 'account-modal-body';

      if (mode === 'profile' && isLoggedIn) {
        const st = storage.getState();
        const unique = storage.getUniqueOwnedCount();
        const total = storage.getTotalCardsOwned();
        body.innerHTML = `
          <div class="account-profile-grid">
            <div class="account-stat-tile">
              <div class="account-stat-val">${unique} / ${CARDS.length}</div>
              <div class="account-stat-lbl">Cartes uniques</div>
            </div>
            <div class="account-stat-tile">
              <div class="account-stat-val">${total}</div>
              <div class="account-stat-lbl">Total en album</div>
            </div>
            <div class="account-stat-tile">
              <div class="account-stat-val">${st.stats.packsOpened}</div>
              <div class="account-stat-lbl">Boosters ouverts</div>
            </div>
            <div class="account-stat-tile">
              <div class="account-stat-val">${st.stats.battlesWon} / ${st.stats.battlesPlayed}</div>
              <div class="account-stat-lbl">Victoires</div>
            </div>
          </div>
          <div style="font-size:11.5px;color:#475569;background:#f0fdf4;border:1px solid #bbf7d0;padding:8px 11px;border-radius:10px;line-height:1.4;">
            ✅ Votre collection, votre deck actif et vos statistiques sont enregistrés automatiquement dans la base SQLite (<code>server/uma_tcg.db</code>).
          </div>
          <button class="btn btn-ghost" id="acc-logout-btn" style="width:100%;color:#dc2626;border-color:#fecaca;">
            🚪 Se déconnecter
          </button>
        `;
        body.querySelector('#acc-logout-btn')?.addEventListener('click', async () => {
          soundEngine.playClick();
          await storage.logout();
          onToast('Déconnecté (mode Invité local)');
          onAuthChange();
          mode = 'login';
          renderContent();
        });
      } else if (mode === 'login' || mode === 'register') {
        const isReg = mode === 'register';
        body.innerHTML = `
          <form id="acc-form" class="account-form">
            <label class="account-field">
              <span>Pseudo de Dresseur</span>
              <input type="text" id="acc-username" required minlength="3" maxlength="24" autocomplete="username" placeholder="ex: SpicaMaster" />
            </label>
            <label class="account-field">
              <span>Mot de passe</span>
              <input type="password" id="acc-password" required minlength="4" autocomplete="${isReg ? 'new-password' : 'current-password'}" placeholder="4 caractères minimum" />
            </label>
            ${
              isReg
                ? `<label class="account-check">
                     <input type="checkbox" id="acc-import" checked />
                     <span>Importer mes cartes actuelles (${storage.getUniqueOwnedCount()} uniques) dans ce compte</span>
                   </label>`
                : ''
            }
            <div id="acc-error" class="account-error" style="display:none;"></div>
            <button type="submit" class="btn btn-primary" id="acc-submit" style="width:100%;" ${serverOk ? '' : 'disabled'}>
              ${isReg ? '✨ Créer mon compte & Sauvegarder' : '🔑 Se connecter'}
            </button>
          </form>
        `;

        const form = body.querySelector('#acc-form');
        const errEl = body.querySelector('#acc-error');
        const submitBtn = body.querySelector('#acc-submit');

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const username = body.querySelector('#acc-username').value.trim();
          const password = body.querySelector('#acc-password').value;
          const importLocal = isReg ? body.querySelector('#acc-import').checked : false;

          errEl.style.display = 'none';
          submitBtn.disabled = true;
          submitBtn.textContent = 'Chargement…';

          const res = isReg
            ? await storage.register(username, password, importLocal)
            : await storage.login(username, password);

          if (!res.ok) {
            errEl.textContent = res.error || 'Erreur de connexion.';
            errEl.style.display = 'block';
            submitBtn.disabled = false;
            submitBtn.textContent = isReg ? '✨ Créer mon compte & Sauvegarder' : '🔑 Se connecter';
            return;
          }

          soundEngine.playPackBurst();
          onToast(isReg ? `Bienvenue ${res.user.username} ! Compte créé.` : `Bon retour ${res.user.username} !`);
          onAuthChange();
          backdrop.remove();
        });
      } else if (mode === 'leaderboard') {
        body.innerHTML = `<div style="font-size:12px;color:#64748b;text-align:center;padding:12px;">Chargement du classement…</div>`;
        modal.appendChild(body);
        const rows = await storage.getLeaderboard();
        if (rows.length === 0) {
          body.innerHTML = `<div style="font-size:12px;color:#64748b;text-align:center;padding:14px;">Aucun compte enregistré pour le moment. Créez le premier !</div>`;
        } else {
          body.innerHTML = `
            <div class="leaderboard-list">
              ${rows
                .map(
                  (r, i) => `
                  <div class="leaderboard-row ${user && user.username === r.username ? 'is-me' : ''}">
                    <span class="lb-rank">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}</span>
                    <div class="lb-info">
                      <div class="lb-name">${r.username}</div>
                      <div class="lb-sub">🎁 ${r.packsOpened} packs · 🏆 ${r.battlesWon} V</div>
                    </div>
                    <div class="lb-score">${r.uniqueCards}/${CARDS.length}</div>
                  </div>`
                )
                .join('')}
            </div>
          `;
        }
        header.querySelector('#acc-close-x')?.addEventListener('click', () => backdrop.remove());
        return;
      }

      modal.appendChild(body);
      header.querySelector('#acc-close-x')?.addEventListener('click', () => backdrop.remove());
    };

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.remove();
    });

    backdrop.appendChild(modal);
    const host = document.querySelector('.phone-shell') || document.body;
    host.appendChild(backdrop);

    renderContent();
  }

  Object.assign(ns, { openAccountModal });
})(window.UmaTCG = window.UmaTCG || {});
