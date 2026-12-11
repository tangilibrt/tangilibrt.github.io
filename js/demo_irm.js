/* Démo IRM (PRJ-03, intercalaire Démo). Chargement paresseux : au chargement de la page, ce fichier ne
   télécharge rien. La galerie n'est lue qu'à la première ouverture de l'intercalaire (évènement
   'intercalaire:actif' émis par bureau.js), le modèle et onnxruntime-web qu'au premier usage (IRM.charger).
   Aucune donnée n'est envoyée : tout se calcule dans le navigateur. */
(function (global) {
  'use strict';

  var BASE = 'modele/';
  var DOSSIER_GALERIE = BASE + 'galerie/';
  var NB_VIGNETTES = 12;
  var CLASSES_SECOURS = ['glioma', 'meningioma', 'notumor', 'pituitary'];

  var initialise = false;
  var etatDemo = null;         /* { type, cle, valeurs, action } : de quoi réécrire l'état dans l'autre langue */
  var progresInfo = null;      /* dernier { recu, total } du téléchargement */
  var etatGalerie = null;      /* { type: 'chargement' | 'vide' | 'indisponible', erreur } */
  var vignettes = [];          /* [{ bouton, tag, entree, numero }] */
  var jeton = 0;               /* ne garde que la dernière analyse demandée */
  var courant = null;          /* { pred, pre } de l'image affichée */
  var vignetteActive = null;
  var els = {};

  /* ---------- Adaptation du format de galerie.json (seul endroit qui connaît ses champs) ---------- */
  function adapterEntree(e) {
    return {
      fichier: e.fichier,
      vraieClasse: e.vraie_classe,
      prediction: e.prediction,
      probas: e.probabilites,
      confiance: e.confiance,
      echec: !!e.cas_echec
    };
  }

  /* ---------- Utilitaires ---------- */
  function el(tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte !== undefined) n.textContent = texte;
    return n;
  }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function t(cle, valeurs) { return global.I18N.t(cle, valeurs); }
  function pct(p) {
    if (p < 0.0005) return t('js_demo_pourcent_faible');
    return t('js_format_pourcent', { valeur: global.I18N.nombre(p * 100, 1) });
  }
  function mo(n) { return t('js_demo_format_mo', { valeur: global.I18N.nombre(n / 1e6, 1) }); }
  /* Erreur dont le message se réécrit dans la langue courante (cle + valeurs conservées). */
  function erreurI18n(cle, valeurs) {
    var e = new Error(t(cle, valeurs));
    e.cle = cle;
    e.valeurs = valeurs;
    return e;
  }
  function texteErreur(e) {
    return e && e.cle ? t(e.cle, e.valeurs) : (e && e.message ? e.message : t('js_demo_erreur_inconnue'));
  }
  function libelleClasse(nom) {
    var cle = 'js_demo_libelle_' + nom;
    var v = t(cle);
    return v === cle ? nom : v;
  }
  function libelles() { return classes().map(libelleClasse); }
  function classes() {
    var c = global.IRM && global.IRM.config;
    return c && c.classes ? c.classes : CLASSES_SECOURS;
  }
  function libelleDe(nomClasse) { return libelleClasse(nomClasse); }
  function apresPeinture() {
    return new Promise(function (resolve) {
      requestAnimationFrame(function () { setTimeout(resolve, 0); });
    });
  }

  /* ---------- Carte de couleurs « turbo » (approximation polynomiale) ---------- */
  function turbo(x) {
    x = x < 0 ? 0 : x > 1 ? 1 : x;
    var r = 0.13572138 + x * (4.61539260 + x * (-42.66032258 + x * (132.13108234 + x * (-152.94239396 + x * 59.28637943))));
    var g = 0.09140261 + x * (2.19418839 + x * (4.84296658 + x * (-14.18503333 + x * (4.27729857 + x * 2.82956604))));
    var b = 0.10667330 + x * (12.64194608 + x * (-60.58204836 + x * (110.36276771 + x * (-89.90310912 + x * 27.34824973))));
    function c(v) { v = Math.round(v * 255); return v < 0 ? 0 : v > 255 ? 255 : v; }
    return [c(r), c(g), c(b)];
  }
  var table = null;
  function tableTurbo() {
    if (table) return table;
    table = [];
    for (var i = 0; i < 256; i++) table.push(turbo(i / 255));
    return table;
  }

  function dessinerCam() {
    if (!courant) return;
    var k = parseInt(els.classeCam.value, 10);
    var carte = global.IRM.cam(courant.pred.cartes, k);
    var ctx = els.canvasCam.getContext('2d');
    var img = ctx.createImageData(224, 224);
    var t = tableTurbo();
    for (var i = 0; i < carte.length; i++) {
      var v = carte[i];
      var c = t[Math.max(0, Math.min(255, Math.round(v * 255)))];
      var a = Math.max(0, Math.min(1, v * 1.8));
      img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2];
      img.data[i * 4 + 3] = Math.round(a * 255);
    }
    ctx.putImageData(img, 0, 0);
  }

  function appliquerReglagesCam() {
    var actif = els.camActif.checked;
    els.canvasCam.style.visibility = actif ? 'visible' : 'hidden';
    els.camOpacite.disabled = !actif;
    els.classeCam.disabled = !actif;
    els.canvasCam.style.opacity = String(els.camOpacite.value / 100);
  }

  /* ---------- État (progression, calcul, erreurs) ---------- */
  /* cle : clé de traduction, ou fonction qui compose le texte (préfixe + détail d'une erreur) */
  function texteEtat(e) { return typeof e.cle === 'function' ? e.cle() : t(e.cle, e.valeurs); }
  function etat(type, cle, valeurs, action) {
    var z = els.etat;
    vider(z);
    etatDemo = type ? { type: type, cle: cle, valeurs: valeurs, action: action } : null;
    if (!type) { z.hidden = true; z.removeAttribute('data-etat'); return; }
    z.hidden = false;
    z.setAttribute('data-etat', type);
    z.appendChild(el('span', 'demo-etat-texte', texteEtat(etatDemo)));
    if (type === 'chargement') {
      progresInfo = null;
      var p = document.createElement('progress');
      p.id = 'demo-progression';
      p.max = 100;
      p.setAttribute('aria-label', t('js_demo_progression_aria'));
      z.appendChild(p);
    }
    if (action) {
      var b = el('button', 'tampon', t(action.cle));
      b.type = 'button';
      b.addEventListener('click', action.fn);
      z.appendChild(b);
    }
  }
  function progression(info) {
    var p = document.getElementById('demo-progression');
    var texte = els.etat.querySelector('.demo-etat-texte');
    if (!p || !texte) return;
    progresInfo = info;
    if (info.total) {
      p.max = info.total;
      p.value = info.recu;
      texte.textContent = t('js_demo_telechargement_total', {
        recu: mo(info.recu), total: mo(info.total), pourcentage: global.I18N.nombre(100 * info.recu / info.total, 0)
      });
    } else {
      p.removeAttribute('value');
      texte.textContent = t('js_demo_telechargement_seul', { recu: mo(info.recu) });
    }
  }
  /* Réécrit l'état affiché (message d'erreur, progression) dans la langue courante. */
  function rendreEtat() {
    var z = els.etat;
    if (!etatDemo || z.hidden) return;
    var texte = z.querySelector('.demo-etat-texte');
    if (texte) texte.textContent = texteEtat(etatDemo);
    var p = document.getElementById('demo-progression');
    if (p) p.setAttribute('aria-label', t('js_demo_progression_aria'));
    if (etatDemo.type === 'chargement' && progresInfo) progression(progresInfo);
    var b = z.querySelector('button.tampon');
    if (b && etatDemo.action) b.textContent = t(etatDemo.action.cle);
  }

  /* ---------- Galerie ---------- */
  function chargerGalerie() {
    var ul = els.galerie;
    vider(ul);
    vignettes = [];
    etatGalerie = { type: 'chargement' };
    rendreGalerieVide();
    fetch(DOSSIER_GALERIE + 'galerie.json').then(function (r) {
      if (!r.ok) throw erreurI18n('js_demo_erreur_galerie_introuvable', { statut: r.status });
      return r.json();
    }).then(function (liste) {
      var entrees = liste.slice(0, NB_VIGNETTES).map(adapterEntree);
      vider(ul);
      etatGalerie = null;
      entrees.forEach(function (e, i) {
        var li = el('li');
        var b = el('button', 'demo-vignette');
        b.type = 'button';
        b.setAttribute('aria-pressed', 'false');
        var tag = null;
        var img = document.createElement('img');
        img.src = DOSSIER_GALERIE + e.fichier;
        img.alt = '';
        img.width = 224; img.height = 224;
        img.loading = 'lazy';
        b.appendChild(img);
        if (e.echec) {
          tag = el('span', 'echec');
          tag.setAttribute('aria-hidden', 'true');
          b.appendChild(tag);
        }
        vignettes.push({ bouton: b, tag: tag, entree: e, numero: i + 1 });
        b.addEventListener('click', function () { analyser({ type: 'galerie', entree: e, bouton: b }); });
        li.appendChild(b);
        ul.appendChild(li);
      });
      majVignettes();
      if (!entrees.length) { etatGalerie = { type: 'vide' }; rendreGalerieVide(); }
    }).catch(function (err) {
      vider(ul);
      vignettes = [];
      etatGalerie = { type: 'indisponible', erreur: err };
      rendreGalerieVide();
    });
  }
  /* Ligne d'information de la galerie (chargement, vide, indisponible), dans la langue courante. */
  function rendreGalerieVide() {
    var ul = els.galerie;
    if (!etatGalerie) return;
    vider(ul);
    if (etatGalerie.type === 'chargement') {
      ul.appendChild(el('li', 'demo-galerie-vide', t('js_demo_galerie_chargement')));
    } else if (etatGalerie.type === 'vide') {
      ul.appendChild(el('li', 'demo-galerie-vide', t('js_demo_galerie_vide')));
    } else {
      var li = el('li', 'demo-galerie-vide', t('js_demo_galerie_indisponible', { erreur: texteErreur(etatGalerie.erreur) }));
      var b = el('button', 'tampon', t('js_demo_bouton_reessayer'));
      b.type = 'button';
      b.addEventListener('click', chargerGalerie);
      li.appendChild(b);
      ul.appendChild(li);
    }
  }
  /* Libellés accessibles et étiquettes des vignettes, dans la langue courante. */
  function majVignettes() {
    vignettes.forEach(function (v) {
      v.bouton.setAttribute('aria-label', t('js_demo_vignette_aria', {
        numero: v.numero,
        classe: libelleDe(v.entree.vraieClasse),
        suffixe_echec: v.entree.echec ? t('js_demo_suffixe_echec') : ''
      }));
      if (v.tag) v.tag.textContent = t('js_demo_tag_echec');
    });
  }

  /* ---------- Analyse ---------- */
  function formatAccepte(f) {
    if (f.type) return f.type === 'image/png' || f.type === 'image/jpeg';
    return /\.(png|jpe?g)$/i.test(f.name || '');
  }

  async function analyser(source) {
    var moi = ++jeton;
    var etape = 'fichier';
    var reprise = function () { analyser(source); };
    if (vignetteActive) vignetteActive.setAttribute('aria-pressed', 'false');
    vignetteActive = source.bouton || null;
    if (vignetteActive) vignetteActive.setAttribute('aria-pressed', 'true');
    try {
      var blob;
      if (source.type === 'galerie') {
        etat('calcul', 'js_demo_etat_lecture_exemple');
        var rep = await fetch(DOSSIER_GALERIE + source.entree.fichier);
        if (!rep.ok) throw erreurI18n('js_demo_erreur_exemple_introuvable', { statut: rep.status });
        blob = await rep.blob();
      } else {
        if (!formatAccepte(source.fichier)) {
          els.resultat.hidden = true;
          etat('erreur', 'js_demo_erreur_format');
          return;
        }
        blob = source.fichier;
      }
      if (moi !== jeton) return;

      etape = 'modele';
      if (!global.IRM || !global.PretraitementIRM) throw erreurI18n('js_demo_erreur_scripts');
      if (!global.IRM.config) etat('chargement', 'js_demo_etat_telechargement_modele');
      await global.IRM.charger(BASE, progression);
      if (moi !== jeton) return;

      etape = 'image';
      etat('calcul', 'js_demo_etat_calcul');
      await apresPeinture();
      var pre = await global.IRM.pretraiter(blob, { dejaPretraitee: source.type === 'galerie' });
      if (moi !== jeton) return;

      etape = 'calcul';
      var pred = await global.IRM.predire(pre);
      if (moi !== jeton) return;

      etat(null);
      afficher(source, pre, pred);
    } catch (err) {
      if (moi !== jeton) return;
      console.error(err);
      els.resultat.hidden = true;
      /* préfixe selon l'étape, puis détail : les deux se réécrivent si la langue change */
      etat('erreur', function () { return t('js_demo_erreur_prefixe_' + etape) + texteErreur(err); }, null,
        { cle: 'js_demo_bouton_reessayer', fn: reprise });
    }
  }

  function afficher(source, pre, pred) {
    courant = { pre: pre, pred: pred, source: source };
    els.resultat.hidden = false;
    els.canvasIrm.getContext('2d').putImageData(pre.image224, 0, 0);
    rendreTextes(String(pred.classe));
    appliquerReglagesCam();
    dessinerCam();
  }

  /* Tous les textes du résultat courant (libellés, pourcentages, note) : rappelé tel quel quand la langue change,
     sans refaire l'inférence ni toucher aux canvas. choixCam : classe CAM à (re)sélectionner. */
  function rendreTextes(choixCam) {
    var source = courant.source, pred = courant.pred;
    var noms = libelles();

    vider(els.classeCam);
    noms.forEach(function (n, k) {
      var o = el('option', '', k === pred.classe ? t('js_demo_option_predite', { classe: n }) : n);
      o.value = String(k);
      els.classeCam.appendChild(o);
    });
    els.classeCam.value = choixCam;

    els.classeNom.textContent = noms[pred.classe];
    els.confiance.textContent = t('js_demo_confiance', { valeur: pct(pred.confiance) });
    els.tampon.hidden = !pred.doute;

    vider(els.barres);
    noms.forEach(function (n, k) {
      var ligne = el('div', 'demo-barre');
      ligne.appendChild(el('span', 'barre-label', n));
      var piste = el('div', 'barre-piste');
      var rempl = el('div', 'barre-remplissage' + (k === pred.classe ? ' est-max' : ''));
      rempl.style.width = (pred.probas[k] * 100).toFixed(1) + '%';
      piste.appendChild(rempl);
      ligne.appendChild(piste);
      ligne.appendChild(el('span', 'barre-valeur', pct(pred.probas[k])));
      els.barres.appendChild(ligne);
    });

    vider(els.note);
    if (source.type === 'galerie') {
      var e = source.entree;
      els.note.appendChild(el('p', 'vraie' + (e.echec ? ' echec' : ''), t('js_demo_vraie_classe', { classe: libelleDe(e.vraieClasse) })));
      if (e.echec) {
        els.note.appendChild(el('p', '', t('js_demo_echec_explication')));
        var p = el('p');
        /* le lien est inséré à la place de {lien} : sa position dépend de la langue */
        var morceaux = t('js_demo_echec_suite', { lien: '{lien}' }).split('{lien}');
        p.appendChild(document.createTextNode(morceaux[0]));
        var a = el('a', '', t('js_demo_echec_lien'));
        a.href = '#prj-03/resultats';
        a.setAttribute('data-intercalaire-lien', 'resultats');
        p.appendChild(a);
        p.appendChild(document.createTextNode(morceaux.slice(1).join('{lien}')));
        els.note.appendChild(p);
      }
    } else {
      els.note.appendChild(el('p', '', t('js_demo_note_fichier')));
    }
  }

  /* ---------- Initialisation à la première ouverture de l'intercalaire ---------- */
  function initialiser() {
    if (initialise) return;
    var racine = document.getElementById('demo-irm');
    if (!racine) return;
    initialise = true;
    els = {
      galerie: document.getElementById('demo-galerie'),
      depot: document.getElementById('demo-depot'),
      bouton: document.getElementById('demo-bouton-fichier'),
      fichier: document.getElementById('demo-fichier'),
      etat: document.getElementById('demo-etat'),
      resultat: document.getElementById('demo-resultat'),
      canvasIrm: document.getElementById('demo-canvas-irm'),
      canvasCam: document.getElementById('demo-canvas-cam'),
      camActif: document.getElementById('demo-cam-actif'),
      camOpacite: document.getElementById('demo-cam-opacite'),
      classeCam: document.getElementById('demo-cam-classe'),
      classeNom: document.getElementById('demo-classe-nom'),
      confiance: document.getElementById('demo-confiance'),
      tampon: document.getElementById('demo-tampon'),
      barres: document.getElementById('demo-barres'),
      note: document.getElementById('demo-note')
    };

    els.bouton.addEventListener('click', function () { els.fichier.click(); });
    els.fichier.addEventListener('change', function () {
      var f = els.fichier.files && els.fichier.files[0];
      els.fichier.value = '';
      if (f) analyser({ type: 'fichier', fichier: f });
    });
    ['dragenter', 'dragover'].forEach(function (nom) {
      els.depot.addEventListener(nom, function (e) { e.preventDefault(); els.depot.classList.add('survol'); });
    });
    ['dragleave', 'dragend'].forEach(function (nom) {
      els.depot.addEventListener(nom, function () { els.depot.classList.remove('survol'); });
    });
    els.depot.addEventListener('drop', function (e) {
      e.preventDefault();
      els.depot.classList.remove('survol');
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) analyser({ type: 'fichier', fichier: f });
    });
    els.camActif.addEventListener('change', appliquerReglagesCam);
    els.camOpacite.addEventListener('input', appliquerReglagesCam);
    els.classeCam.addEventListener('change', dessinerCam);
    appliquerReglagesCam();

    chargerGalerie();
  }

  /* I18N.pret : traduction appliquée avant la première construction (lien profond #prj-03/demo en français) */
  document.addEventListener('intercalaire:actif', function (e) {
    if (e.detail && e.detail.projet === 'prj-03' && e.detail.id === 'demo') global.I18N.pret.then(initialiser);
  });

  /* Changement de langue : tout ce qui est déjà affiché est réécrit (résultat, état, galerie), sans inférence. */
  document.addEventListener('langue-changee', function () {
    if (!initialise) return;
    rendreEtat();
    rendreGalerieVide();
    majVignettes();
    if (courant && !els.resultat.hidden) rendreTextes(els.classeCam.value);
  });

  global.DemoIRM = { initialiser: initialiser };
})(typeof window !== 'undefined' ? window : globalThis);
