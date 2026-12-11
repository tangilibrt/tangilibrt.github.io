/* bureau.js : le décor (réticule, titre, cartouches) et l'ouverture des dossiers.
   Ne touche à aucun élément géré par mnist.js. */
(function () {
  'use strict';

  var reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var tactile = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

  /* ---------- Date du jour dans le cartouche-titre ---------- */
  var d = new Date();
  var date = ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear();
  var elDate = document.getElementById('date-jour');
  if (elDate) elDate.textContent = date;

  /* ---------- Sous-titre tapé à la machine ---------- */
  var sousTitre = document.querySelector('[data-frappe]');
  if (sousTitre && !reduit) {
    var texte = sousTitre.getAttribute('data-frappe');
    sousTitre.textContent = '';
    sousTitre.classList.add('frappe');
    var n = 0;
    setTimeout(function taper() {
      sousTitre.textContent = texte.slice(0, ++n);
      if (n < texte.length) setTimeout(taper, 28 + Math.random() * 40);
      else setTimeout(function () { sousTitre.classList.remove('frappe'); }, 1500);
    }, 900);
  }

  /* ---------- Réticule + coordonnées (souris uniquement) ---------- */
  var ret = document.getElementById('reticule');
  if (ret && !tactile) {
    var coord = ret.querySelector('.coord');
    var px = 0, py = 0, attente = false;
    var pad = function (v) { return ('0000' + Math.round(v)).slice(-4); };
    document.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      px = e.clientX; py = e.clientY;
      if (attente) return;
      attente = true;
      requestAnimationFrame(function () {
        attente = false;
        ret.classList.add('actif');
        ret.style.setProperty('--x', px + 'px');
        ret.style.setProperty('--y', py + 'px');
        coord.textContent = 'X ' + pad(px) + ' · Y ' + pad(py);
      });
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', function () { ret.classList.remove('actif'); });
  } else if (ret) {
    ret.remove();
  }

  /* ---------- Cartouches des planches ---------- */
  function cell(label, val, cls) {
    return '<div' + (cls ? ' class="' + cls + '"' : '') + '><small>' + label + '</small>' + val + '</div>';
  }
  /* Construits une fois la traduction appliquée (I18N.pret : data-titre est déjà dans la bonne langue),
     puis reconstruits à chaque changement de langue. */
  function construireCartouches() {
    Array.prototype.forEach.call(document.querySelectorAll('.cartouche'), function (c) {
      var ds = c.dataset;
      c.innerHTML =
        cell(I18N.t('js_bureau_cartouche_titre'), ds.titre || '', 'c-titre') +
        cell(I18N.t('js_bureau_cartouche_num'), ds.num || '') +
        cell(I18N.t('js_bureau_cartouche_echelle'), ds.echelle || '1:1') +
        cell(I18N.t('js_bureau_cartouche_dessine'), 'T. LIBERT') +
        cell(I18N.t('js_bureau_cartouche_folio'), ds.folio || '1/1');
    });
  }
  I18N.pret.then(construireCartouches);
  document.addEventListener('langue-changee', construireCartouches);

  /* ---------- Classeurs à intercalaires (PRJ-03) ----------
     Onglets ARIA (tablist), lien profond #projet/intercalaire. Un changement d'onglet remplace
     l'entrée d'historique (replaceState) : le bouton Précédent referme donc le dossier, comme PRJ-01.
     Chaque activation émet l'évènement 'intercalaire:actif' ({ projet, id }) que d'autres modules écoutent. */
  var classeurs = {};
  Array.prototype.forEach.call(document.querySelectorAll('[data-classeur]'), function (zone) {
    var projet = zone.getAttribute('data-classeur');
    var onglets = Array.prototype.slice.call(zone.querySelectorAll('[role="tab"]'));
    var panneaux = {};
    onglets.forEach(function (o) { panneaux[o.getAttribute('data-inter')] = document.getElementById(o.getAttribute('aria-controls')); });
    var courant = null;
    function selectionner(id, opt) {
      opt = opt || {};
      var o = null;
      onglets.forEach(function (t) { if (t.getAttribute('data-inter') === id) o = t; });
      if (!o) o = onglets[0];
      id = o.getAttribute('data-inter');
      if (id === courant) { if (opt.focus) o.focus({ preventScroll: true }); return; }
      courant = id;
      onglets.forEach(function (t) {
        var actif = t === o;
        t.setAttribute('aria-selected', actif ? 'true' : 'false');
        t.tabIndex = actif ? 0 : -1;
        var p = panneaux[t.getAttribute('data-inter')];
        if (p) { p.hidden = !actif; p.classList.remove('arrive'); }
      });
      var panneau = panneaux[id];
      if (panneau && opt.anime !== false && !reduit) {
        void panneau.offsetWidth;
        panneau.classList.add('arrive');
        setTimeout(function () { panneau.classList.remove('arrive'); }, 450);
      }
      if (opt.focus) o.focus({ preventScroll: true });
      /* rangée de post-it défilante (mobile) : on la fait défiler seulement APRÈS la sélection, jamais pendant le focus ou le clic */
      if (o.scrollIntoView) o.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: reduit ? 'auto' : 'smooth' });
      if (opt.hash !== false) history.replaceState(history.state, '', '#' + projet + '/' + id);
      if (opt.defiler && vue.scrollTop > zone.offsetTop) vue.scrollTop = Math.max(0, zone.offsetTop - 70);
      document.dispatchEvent(new CustomEvent('intercalaire:actif', { detail: { projet: projet, id: id } }));
    }

    onglets.forEach(function (o, i) {
      o.addEventListener('click', function () { selectionner(o.getAttribute('data-inter'), { defiler: true }); });
      o.addEventListener('keydown', function (e) {
        var n = onglets.length, j = -1;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') j = (i + 1) % n;
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') j = (i - 1 + n) % n;
        else if (e.key === 'Home') j = 0;
        else if (e.key === 'End') j = n - 1;
        if (j < 0) return;
        e.preventDefault();
        selectionner(onglets[j].getAttribute('data-inter'), { focus: true });
      });
    });
    /* liens internes vers un intercalaire : <a data-intercalaire-lien="resultats"> */
    zone.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('[data-intercalaire-lien]') : null;
      if (!a) return;
      e.preventDefault();
      selectionner(a.getAttribute('data-intercalaire-lien'), { defiler: true });
    });
    classeurs[projet] = { selectionner: function (id, opt) { courant = courant === id && opt && opt.force ? null : courant; selectionner(id, opt); } };
    /* le contenu d'un autre module peut demander un intercalaire */
    document.addEventListener('intercalaire:aller', function (e) {
      if (e.detail && e.detail.projet === projet) selectionner(e.detail.id, { defiler: true });
    });
  });

  /* ---------- Dossiers : ouverture et fermeture ---------- */
  var vue = document.getElementById('vue-dossier');
  var titreOuvert = document.getElementById('titre-ouvert');
  var boutonFermer = document.getElementById('refermer');
  var projets = {};
  Array.prototype.forEach.call(document.querySelectorAll('.contenu-projet'), function (p) {
    projets[p.getAttribute('data-projet')] = p;
  });
  var declencheur = null;
  var ouvert = null;

  function ouvrir(id, depuisHash, sousId) {
    if (!projets[id] || ouvert === id) return;
    Object.keys(projets).forEach(function (k) { projets[k].hidden = k !== id; });
    titreOuvert.textContent = id.toUpperCase();
    vue.classList.remove('ouvre', 'ferme');
    vue.hidden = false;
    void vue.offsetWidth;                 /* relance les animations */
    vue.classList.add('ouvre');
    vue.scrollTop = 0;
    document.body.classList.add('dossier-ouvert-actif');
    ouvert = id;
    if (classeurs[id]) classeurs[id].selectionner(sousId || null, { hash: false, anime: false });
    if (!depuisHash) history.pushState({ dossier: id }, '', '#' + id);
    setTimeout(function () { boutonFermer.focus({ preventScroll: true }); }, reduit ? 0 : 600);
  }

  function fermer(depuisHash) {
    if (!ouvert) return;
    ouvert = null;
    var fin = function () {
      if (ouvert) return;                 /* un autre dossier a été ouvert entre-temps */
      vue.hidden = true;
      vue.classList.remove('ouvre', 'ferme');
      document.body.classList.remove('dossier-ouvert-actif');
      if (declencheur) declencheur.focus({ preventScroll: true });
    };
    if (reduit) fin();
    else { vue.classList.add('ferme'); setTimeout(fin, 280); }
    if (!depuisHash && location.hash) history.pushState({}, '', location.pathname + location.search);
  }

  Array.prototype.forEach.call(document.querySelectorAll('.dossier[data-ouvre]'), function (b) {
    b.addEventListener('click', function () {
      declencheur = b;
      ouvrir(b.getAttribute('data-ouvre'));
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.dossier[data-scelle]'), function (b) {
    b.addEventListener('click', function () {
      b.classList.remove('secoue');
      void b.offsetWidth;
      b.classList.add('secoue');
    });
  });
  boutonFermer.addEventListener('click', function () { fermer(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && ouvert) fermer(false);
  });
  vue.addEventListener('click', function (e) {
    if (e.target === vue) fermer(false);  /* clic sur le fond sombre */
  });

  /* Lien direct (#prj-01) et bouton Précédent du navigateur */
  function suivreHash() {
    var morceaux = location.hash.slice(1).split('/');
    var id = morceaux[0], sousId = morceaux[1] || null;
    if (projets[id]) {
      if (ouvert === id) { if (sousId && classeurs[id]) classeurs[id].selectionner(sousId, { hash: false }); }
      else ouvrir(id, true, sousId);
    } else fermer(true);
  }
  window.addEventListener('popstate', suivreHash);
  window.addEventListener('hashchange', suivreHash);
  if (location.hash) suivreHash();

  /* Journal (PRJ-03) : « cf. D-04 » fait défiler jusqu'à l'entrée sans toucher au hash (qui sert à la navigation) */
  var panJournal = document.getElementById('pan-journal');
  if (panJournal) panJournal.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a.journal-renvoi') : null;
    if (!a) return;
    var cible = document.getElementById((a.getAttribute('href') || '').slice(1));
    if (!cible || !panJournal.contains(cible)) return;
    e.preventDefault();
    cible.scrollIntoView({ block: 'center', behavior: reduit ? 'auto' : 'smooth' });
    cible.focus({ preventScroll: true });
  });

  /* La barre du dossier ouvert reste collée en haut pour garder « Refermer » accessible ;
     l'étiquette PRJ, elle, appartient au bord du dossier : on la masque dès que ce bord sort de l'écran. */
  vue.addEventListener('scroll', function () {
    document.body.classList.toggle('dossier-defile', vue.scrollTop > 12);
  }, { passive: true });
})();
