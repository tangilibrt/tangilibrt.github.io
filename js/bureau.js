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
  Array.prototype.forEach.call(document.querySelectorAll('.cartouche'), function (c) {
    var ds = c.dataset;
    c.innerHTML =
      cell('Titre', ds.titre || '', 'c-titre') +
      cell('N°', ds.num || '') +
      cell('Échelle', ds.echelle || '1:1') +
      cell('Dessiné', 'T. LIBERT') +
      cell('Folio', ds.folio || '1/1');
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

  function ouvrir(id, depuisHash) {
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
    var id = location.hash.slice(1);
    if (projets[id]) ouvrir(id, true);
    else fermer(true);
  }
  window.addEventListener('popstate', suivreHash);
  window.addEventListener('hashchange', suivreHash);
  if (location.hash) suivreHash();
})();
