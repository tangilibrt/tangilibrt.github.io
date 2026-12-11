/* i18n.js : site bilingue anglais / français (anglais par défaut).
   Le HTML est écrit en anglais : sans JavaScript, ou pour un moteur de recherche, la page est en anglais.
   Langue choisie par priorité : paramètre d'URL ?lang=fr|en, puis localStorage, sinon anglais (pas de détection du navigateur).
   Le dictionnaire de la langue courante est chargé au démarrage (en anglais : en.json, nécessaire aux textes
   produits par les scripts ; en français : fr.json). L'autre langue n'est téléchargée qu'au premier basculement.
   Ce script est chargé dans <head>, avant tous les autres : si la langue initiale est le français, la page reste
   masquée (quelques centaines de millisecondes au plus) jusqu'à ce que la traduction soit appliquée, pour éviter
   un flash d'anglais. I18N.pret se résout alors ; les modules qui produisent du texte (bureau.js, mnist.js,
   demo_irm.js) attendent cette promesse avant de s'initialiser. */
(function (global) {
  'use strict';

  var LANGUES = ['en', 'fr'];
  var CLE_STOCKAGE = 'langue';
  var DELAI_SECOURS_MS = 4000;
  var doc = global.document;
  var racine = doc.documentElement;

  /* dossier des dictionnaires : relatif à ce script (js/i18n.js → i18n/), donc valable aussi depuis tests/ */
  var script = doc.currentScript;
  /* même numéro de version que le script (js/i18n.js?v=...), pour que les dictionnaires ne restent pas en cache */
  var VERSION = script && script.src.indexOf('?v=') > -1 ? script.src.slice(script.src.indexOf('?v=')) : '';
  var DOSSIER = script && script.src ? new URL('../i18n/', script.src).href : 'i18n/';

  var dictionnaires = {};
  var chargements = {};
  var courante = 'en';
  var jeton = 0;

  /* ---------- Choix de la langue ---------- */
  function valide(l) { return LANGUES.indexOf(l) >= 0 ? l : null; }

  function langueInitiale() {
    var depuisUrl = null;
    try { depuisUrl = valide(new URLSearchParams(global.location.search).get('lang')); } catch (e) { /* URL illisible */ }
    if (depuisUrl) return depuisUrl;
    try { var stockee = valide(global.localStorage.getItem(CLE_STOCKAGE)); if (stockee) return stockee; } catch (e) { /* stockage indisponible */ }
    return 'en';
  }

  function memoriser(langue) {
    try { global.localStorage.setItem(CLE_STOCKAGE, langue); } catch (e) { /* stockage indisponible */ }
  }

  /* ---------- Dictionnaires ---------- */
  function charger(langue) {
    if (dictionnaires[langue]) return Promise.resolve(dictionnaires[langue]);
    if (!chargements[langue]) {
      chargements[langue] = fetch(DOSSIER + langue + '.json' + VERSION).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (d) {
        dictionnaires[langue] = d;
        return d;
      }).catch(function (e) {
        chargements[langue] = null;
        throw e;
      });
    }
    return chargements[langue];
  }

  function interpoler(modele, valeurs) {
    if (!valeurs) return modele;
    return modele.replace(/\{(\w+)\}/g, function (m, nom) {
      return Object.prototype.hasOwnProperty.call(valeurs, nom) && valeurs[nom] !== undefined && valeurs[nom] !== null ? String(valeurs[nom]) : m;
    });
  }

  /* Texte de la clé dans la langue courante ; repli : la valeur anglaise, puis la clé elle-même. */
  function t(cle, valeurs) {
    var d = dictionnaires[courante];
    var v = d && Object.prototype.hasOwnProperty.call(d, cle) ? d[cle] : undefined;
    if (v === undefined && dictionnaires.en && Object.prototype.hasOwnProperty.call(dictionnaires.en, cle)) v = dictionnaires.en[cle];
    if (v === undefined) v = cle;
    return interpoler(v, valeurs);
  }

  /* Nombre avec un nombre de décimales garanti : 0.923 en anglais, 0,923 en français. */
  function nombre(x, decimales) {
    var s = Number(x).toFixed(decimales === undefined ? 0 : decimales);
    return courante === 'fr' ? s.replace('.', ',') : s;
  }

  /* ---------- Application au document ---------- */
  function appliquer(portee) {
    portee = portee || doc;
    var i, n;
    n = portee.querySelectorAll('[data-i18n]');
    for (i = 0; i < n.length; i++) n[i].textContent = t(n[i].getAttribute('data-i18n'));
    n = portee.querySelectorAll('[data-i18n-html]');
    for (i = 0; i < n.length; i++) n[i].innerHTML = t(n[i].getAttribute('data-i18n-html'));
    n = portee.querySelectorAll('[data-i18n-attr]');
    for (i = 0; i < n.length; i++) {
      n[i].getAttribute('data-i18n-attr').split(';').forEach(function (paire) {
        var k = paire.indexOf(':');
        if (k > 0) n[i].setAttribute(paire.slice(0, k), t(paire.slice(k + 1)));
      });
    }
    n = portee.querySelectorAll('[data-i18n-src]');
    for (i = 0; i < n.length; i++) n[i].setAttribute('src', t(n[i].getAttribute('data-i18n-src')));
  }

  function majEnTete() {
    racine.setAttribute('lang', courante);
    var loc = doc.querySelector('meta[property="og:locale"]');
    var alt = doc.querySelector('meta[property="og:locale:alternate"]');
    if (loc) loc.setAttribute('content', courante === 'fr' ? 'fr_FR' : 'en_GB');
    if (alt) alt.setAttribute('content', courante === 'fr' ? 'en_GB' : 'fr_FR');
    var boutons = doc.querySelectorAll('.langue button[data-langue]');
    for (var i = 0; i < boutons.length; i++) {
      boutons[i].setAttribute('aria-pressed', boutons[i].getAttribute('data-langue') === courante ? 'true' : 'false');
    }
  }

  function majUrl() {
    try {
      var u = new URL(global.location.href);
      u.searchParams.set('lang', courante);
      global.history.replaceState(global.history.state, '', u.pathname + u.search + u.hash);
    } catch (e) { /* contexte sans historique (file://, iframe) */ }
  }

  /* ---------- Changement de langue (sans rechargement) ---------- */
  function changer(langue) {
    langue = valide(langue);
    if (!langue) return Promise.resolve(false);
    var moi = ++jeton;
    return charger(langue).then(function () {
      if (moi !== jeton) return false;
      var vue = doc.getElementById('vue-dossier');
      var haut = vue ? vue.scrollTop : 0;
      var x = global.pageXOffset, y = global.pageYOffset;
      var restaurer = function () {
        if (vue && vue.scrollTop !== haut) vue.scrollTop = haut;
        if (global.pageXOffset !== x || global.pageYOffset !== y) global.scrollTo(x, y);
      };
      courante = langue;
      memoriser(langue);
      appliquer(doc);
      majEnTete();
      majUrl();
      doc.dispatchEvent(new CustomEvent('langue-changee', { detail: { langue: langue } }));
      restaurer();
      global.requestAnimationFrame(function () { restaurer(); global.requestAnimationFrame(restaurer); });
      return true;
    }).catch(function (e) {
      if (global.console) global.console.warn('i18n : dictionnaire indisponible (' + langue + ') : ' + e.message);
      return false;
    });
  }

  /* ---------- Démarrage ---------- */
  var initiale = langueInitiale();
  courante = initiale;
  var masque = null;
  if (initiale === 'fr') {
    masque = doc.createElement('style');
    masque.textContent = 'html.i18n-attente body{visibility:hidden}';
    doc.head.appendChild(masque);
    racine.classList.add('i18n-attente');
  }
  function reveler() {
    racine.classList.remove('i18n-attente');
    if (masque && masque.parentNode) masque.parentNode.removeChild(masque);
  }
  var minuterie = setTimeout(reveler, DELAI_SECOURS_MS);

  var domPret = new Promise(function (resolve) {
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', resolve);
    else resolve();
  });

  var pret = Promise.all([charger(initiale).catch(function () {
    /* dictionnaire de la langue initiale introuvable : on reste en anglais, le HTML l'est déjà */
    courante = 'en';
    return charger('en').catch(function () { return null; });
  }), domPret]).then(function () {
    if (courante === 'fr') appliquer(doc);
    majEnTete();
  }).then(function () {
    clearTimeout(minuterie);
    reveler();
  });

  doc.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.langue button[data-langue]') : null;
    if (b) changer(b.getAttribute('data-langue'));
  });

  global.I18N = {
    langue: function () { return courante; },
    changer: changer,
    t: t,
    nombre: nombre,
    appliquer: appliquer,
    pret: pret
  };
})(window);
