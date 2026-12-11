/* Démo MNIST : chargement du modèle ONNX, dessin, prédiction dans le navigateur. */
(function (global) {
  'use strict';

  const VERSION_ORT = '1.23.2';
  const SEUIL_REJET = 0.6;
  const PERIODE_MS = 150;
  const TAILLE = 280;

  let session = null;
  let config = null;

  /* Charge le JSON de configuration puis le modèle. base = chemin vers la racine du site. */
  async function charger(base) {
    base = base || '';
    if (typeof ort === 'undefined') {
      throw new Error(I18N.t('js_mnist_erreur_ort_absent'));
    }
    const urlJson = base + 'modele/cnngap_mnist.json';
    const reponse = await fetch(urlJson);
    if (!reponse.ok) {
      throw new Error(I18N.t('js_mnist_erreur_fichier_absent', { url: urlJson, statut: reponse.status }));
    }
    config = await reponse.json();

    const urlOnnx = base + 'modele/' + config.onnx;
    const reponseOnnx = await fetch(urlOnnx);
    if (!reponseOnnx.ok) {
      throw new Error(I18N.t('js_mnist_erreur_fichier_absent', { url: urlOnnx, statut: reponseOnnx.status }));
    }
    const octets = new Uint8Array(await reponseOnnx.arrayBuffer());

    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths =
      'https://cdn.jsdelivr.net/npm/onnxruntime-web@' + VERSION_ORT + '/dist/';
    session = await ort.InferenceSession.create(octets, { executionProviders: ['wasm'] });
    return config;
  }

  /* Softmax stable : on soustrait le max avant l'exponentielle. */
  function softmax(logits) {
    let max = -Infinity;
    for (let i = 0; i < logits.length; i++) if (logits[i] > max) max = logits[i];
    const sortie = new Float64Array(logits.length);
    let somme = 0;
    for (let i = 0; i < logits.length; i++) {
      sortie[i] = Math.exp(logits[i] - max);
      somme += sortie[i];
    }
    for (let i = 0; i < logits.length; i++) sortie[i] /= somme;
    return sortie;
  }

  /* entree : Float32Array(784) déjà normalisée → Float64Array(10) de probabilités. */
  async function predire(entree) {
    if (!session) throw new Error(I18N.t('js_mnist_erreur_non_charge'));
    const tenseur = new ort.Tensor('float32', entree, [1, 1, 28, 28]);
    const feeds = {};
    feeds[config.entree] = tenseur;
    const resultat = await session.run(feeds);
    return softmax(resultat[config.sortie].data);
  }

  /* ---------- Interface (planche PL-01) ---------- */

  function initialiserInterface() {
    const toile = document.getElementById('dessin');
    if (!toile) return;
    const ctx = toile.getContext('2d', { willReadFrequently: true });
    const apercu = document.getElementById('apercu');
    const ctxApercu = apercu ? apercu.getContext('2d') : null;
    const elChiffre = document.getElementById('chiffre');
    const elConfiance = document.getElementById('confiance');
    const elEtat = document.getElementById('etat');
    const elAccuracy = document.getElementById('val-accuracy');
    const boutonEffacer = document.getElementById('effacer');
    const remplissages = [];
    const valeurs = [];
    for (let k = 0; k < 10; k++) {
      remplissages.push(document.querySelector('.barre-remplissage[data-classe="' + k + '"]'));
      valeurs.push(document.querySelector('.barre-valeur[data-classe="' + k + '"]'));
    }

    let pret = false;
    let modifie = false;
    let occupe = false;
    let trace = false;
    let dernier = null;
    let etatCourant = null;      /* { code, cle, valeurs } : de quoi réécrire le message dans l'autre langue */
    let dernieresProbas = null;
    let valAccuracy = null;

    function etat(code, cle, valeurs) {
      if (!elEtat) return;
      etatCourant = { code: code, cle: cle, valeurs: valeurs };
      elEtat.dataset.etat = code;
      elEtat.textContent = I18N.t(cle, valeurs);
    }

    function pourcent(p) {
      return I18N.t('js_format_pourcent', { valeur: I18N.nombre(p * 100, 1) });
    }

    function afficherAccuracy() {
      if (elAccuracy && valAccuracy !== null) {
        elAccuracy.textContent = I18N.t('js_format_pourcent', { valeur: I18N.nombre(valAccuracy * 100, 2) });
      }
    }

    function viderAffichage() {
      if (elChiffre) elChiffre.textContent = '–';
      if (elConfiance) elConfiance.textContent = '';
      dernieresProbas = null;
      for (let k = 0; k < 10; k++) {
        if (remplissages[k]) {
          remplissages[k].style.width = '0%';
          remplissages[k].classList.remove('est-max');
        }
        if (valeurs[k]) valeurs[k].textContent = '';
      }
      if (ctxApercu) {
        ctxApercu.fillStyle = '#000';
        ctxApercu.fillRect(0, 0, 28, 28);
      }
    }

    function effacer() {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, TAILLE, TAILLE);
      modifie = false;
      viderAffichage();
    }

    function position(e) {
      const rect = toile.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) * TAILLE) / rect.width,
        y: ((e.clientY - rect.top) * TAILLE) / rect.height
      };
    }

    function segment(a, b) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 20;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      modifie = true;
    }

    toile.style.touchAction = 'none';
    toile.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      trace = true;
      toile.setPointerCapture(e.pointerId);
      dernier = position(e);
      segment(dernier, dernier);
    });
    toile.addEventListener('pointermove', function (e) {
      if (!trace) return;
      const p = position(e);
      segment(dernier, p);
      dernier = p;
    });
    function fin() {
      trace = false;
    }
    toile.addEventListener('pointerup', fin);
    toile.addEventListener('pointercancel', fin);
    if (boutonEffacer) boutonEffacer.addEventListener('click', effacer);

    /* Canal rouge du canvas → Uint8Array 280×280. */
    function lire() {
      const rgba = ctx.getImageData(0, 0, TAILLE, TAILLE).data;
      const gris = new Uint8Array(TAILLE * TAILLE);
      for (let i = 0; i < gris.length; i++) gris[i] = rgba[i * 4];
      return gris;
    }

    function dessinerApercu(entree) {
      if (!ctxApercu) return;
      const image = ctxApercu.createImageData(28, 28);
      for (let i = 0; i < 784; i++) {
        const v = Math.round((entree[i] * config.std + config.mean) * 255);
        image.data[i * 4] = v;
        image.data[i * 4 + 1] = v;
        image.data[i * 4 + 2] = v;
        image.data[i * 4 + 3] = 255;
      }
      ctxApercu.putImageData(image, 0, 0);
    }

    function afficher(probas) {
      dernieresProbas = probas;
      let meilleur = 0;
      for (let k = 1; k < 10; k++) if (probas[k] > probas[meilleur]) meilleur = k;
      const rejet = probas[meilleur] < SEUIL_REJET;
      if (elChiffre) elChiffre.textContent = rejet ? '?' : String(config.classes[meilleur]);
      if (elConfiance) elConfiance.textContent = pourcent(probas[meilleur]);
      for (let k = 0; k < 10; k++) {
        if (remplissages[k]) {
          remplissages[k].style.width = (probas[k] * 100).toFixed(1) + '%';
          remplissages[k].classList.toggle('est-max', k === meilleur);
        }
        if (valeurs[k]) valeurs[k].textContent = pourcent(probas[k]);
      }
    }

    /* Toutes les 150 ms si le dessin a changé, jamais deux inférences à la fois. */
    async function cycle() {
      if (!pret || !modifie || occupe) return;
      occupe = true;
      modifie = false;
      try {
        const entree = Pretraitement.preparer(lire(), TAILLE, TAILLE, config.mean, config.std);
        if (entree === null) {
          viderAffichage();
        } else {
          dessinerApercu(entree);
          afficher(await predire(entree));
        }
      } catch (erreur) {
        console.error(erreur);
        etat('erreur', 'js_mnist_erreur_prediction', { message: erreur.message });
      } finally {
        occupe = false;
      }
    }

    effacer();
    etat('chargement', 'js_mnist_etat_chargement');
    charger('')
      .then(function (cfg) {
        pret = true;
        valAccuracy = cfg.val_accuracy;
        afficherAccuracy();
        etat('pret', 'js_mnist_etat_pret');
        setInterval(cycle, PERIODE_MS);
      })
      .catch(function (erreur) {
        console.error(erreur);
        etat('erreur', 'js_mnist_erreur_indisponible', { message: erreur.message });
      });

    /* changement de langue : le texte déjà affiché est réécrit, sans relancer l'inférence */
    document.addEventListener('langue-changee', function () {
      if (etatCourant) etat(etatCourant.code, etatCourant.cle, etatCourant.valeurs);
      afficherAccuracy();
      if (dernieresProbas) afficher(dernieresProbas);
    });
  }

  global.Mnist = { charger: charger, predire: predire, softmax: softmax };

  /* I18N.pret se résout une fois le DOM prêt et la traduction appliquée (voir i18n.js) */
  if (typeof document !== 'undefined' && global.I18N) global.I18N.pret.then(initialiserInterface);
})(typeof window !== 'undefined' ? window : globalThis);
