/* Démo IRM cérébrale : chargement paresseux du modèle ONNX (ResNet18), prédiction calibrée et CAM.
   Dépend de pretraitement_irm.js. onnxruntime-web n'est téléchargé qu'à l'appel de IRM.charger.
   Exécution : onnxruntime-web est lancé avec ort.env.wasm.proxy = true (calcul wasm dans un worker
   géré par la bibliothèque, l'interface reste fluide). Si la création de la session échoue ainsi
   (worker bloqué depuis le CDN), on retente sur le fil principal : l'état est lisible dans IRM.mode
   ('worker' ou 'principal'), la démo peut alors afficher un indicateur de calcul. */
(function (global) {
  'use strict';

  const VERSION_ORT = '1.23.2';
  const URL_ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@' + VERSION_ORT + '/dist/ort.min.js';
  const TAILLE_CAM = 224;
  const COTE_CARTE = 7;

  /* onnxruntime-web déjà présent (chargé par la démo PRJ-01) : on masque ses avertissements
     internes (ex. « Unknown CPU vendor ») avant toute création de session. Ne télécharge rien. */
  if (typeof global.ort !== 'undefined') global.ort.env.logLevel = 'error';

  let promesse = null;
  let session = null;
  let config = null;
  let fc = null;
  let mode = null;

  function chargerScript(url) {
    return new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = url;
      s.onload = resolve;
      s.onerror = function () {
        reject(new Error(global.I18N.t('js_irm_erreur_ort_absent')));
      };
      document.head.appendChild(s);
    });
  }

  async function telecharger(url, onProgress, nom) {
    let reponse;
    try {
      reponse = await fetch(url);
    } catch (e) {
      throw new Error(global.I18N.t('js_irm_erreur_telechargement_inaccessible', { nom: nom, url: url, message: e.message }));
    }
    if (!reponse.ok) {
      throw new Error(global.I18N.t('js_irm_erreur_telechargement_introuvable', { nom: nom, url: url, statut: reponse.status }));
    }
    const entete = reponse.headers.get('Content-Length');
    const total = entete ? parseInt(entete, 10) : null;
    if (!onProgress || !reponse.body || !reponse.body.getReader) {
      const tout = new Uint8Array(await reponse.arrayBuffer());
      if (onProgress) onProgress({ recu: tout.length, total: tout.length });
      return tout;
    }
    const lecteur = reponse.body.getReader();
    const morceaux = [];
    let recu = 0;
    for (;;) {
      const r = await lecteur.read();
      if (r.done) break;
      morceaux.push(r.value);
      recu += r.value.length;
      onProgress({ recu: recu, total: total });
    }
    const tout = new Uint8Array(recu);
    let pos = 0;
    for (const m of morceaux) { tout.set(m, pos); pos += m.length; }
    return tout;
  }

  async function creerSession(octets) {
    ort.env.wasm.numThreads = 1;
    ort.env.logLevel = 'error';    /* masque les avertissements internes (ex. « Unknown CPU vendor ») */
    ort.env.wasm.wasmPaths =
      'https://cdn.jsdelivr.net/npm/onnxruntime-web@' + VERSION_ORT + '/dist/';
    ort.env.wasm.proxy = true;
    try {
      session = await ort.InferenceSession.create(octets, { executionProviders: ['wasm'] });
      mode = 'worker';
    } catch (e) {
      console.warn('Worker onnxruntime-web indisponible, repli sur le fil principal :', e);
      ort.env.wasm.proxy = false;
      session = await ort.InferenceSession.create(octets, { executionProviders: ['wasm'] });
      mode = 'principal';
    }
  }

  async function chargerReel(base, onProgress) {
    base = base === undefined || base === null ? 'modele/' : base;
    if (base && base.charAt(base.length - 1) !== '/') base += '/';
    if (typeof ort === 'undefined') await chargerScript(URL_ORT);
    if (typeof ort === 'undefined') {
      throw new Error(global.I18N.t('js_irm_erreur_ort_absent'));
    }
    const urlJson = base + 'resnet18_irm.json';
    let reponse;
    try {
      reponse = await fetch(urlJson);
    } catch (e) {
      throw new Error(global.I18N.t('js_irm_erreur_config_inaccessible', { url: urlJson, message: e.message }));
    }
    if (!reponse.ok) {
      throw new Error(global.I18N.t('js_irm_erreur_config_introuvable', { url: urlJson, statut: reponse.status }));
    }
    config = await reponse.json();

    const octets = await telecharger(base + config.onnx, onProgress, global.I18N.t('js_irm_nom_modele'));
    const brut = await telecharger(base + config.fc_poids, null, global.I18N.t('js_irm_nom_poids_fc'));
    const attendu = config.fc_forme[0] * config.fc_forme[1];
    if (brut.length !== attendu * 4) {
      throw new Error(global.I18N.t('js_irm_erreur_poids_invalides', { recu: brut.length, attendu: attendu * 4 }));
    }
    fc = new Float32Array(attendu);
    const vue = new DataView(brut.buffer, brut.byteOffset, brut.byteLength);
    for (let i = 0; i < attendu; i++) fc[i] = vue.getFloat32(i * 4, true);

    try {
      await creerSession(octets);
    } catch (e) {
      throw new Error(global.I18N.t('js_irm_erreur_session', { message: e.message }));
    }
    return config;
  }

  /* Idempotent : une seule exécution, même si appelé plusieurs fois en parallèle.
     En cas d'échec, un nouvel appel retente. */
  function charger(base, onProgress) {
    if (!promesse) {
      promesse = chargerReel(base, onProgress).catch(function (e) {
        promesse = null;
        throw e;
      });
    }
    return promesse;
  }

  /* Asynchrone. entree : ImageBitmap, ImageData, Blob/File ou canvas.
     options : { dejaPretraitee: true } saute recadrage, carré et redimensionnement (gris 224 x 224).
     Renvoie une Promise de { tenseur: Float32Array(3*224*224), image224: ImageData, gris224: Uint8Array }. */
  function pretraiter(entree, options) {
    options = Object.assign({}, options);
    if (config) {
      if (config.seuil_bordure !== undefined && options.seuil_bordure === undefined) options.seuil_bordure = config.seuil_bordure;
      if (!options.mean) options.mean = config.imagenet_mean;
      if (!options.std) options.std = config.imagenet_std;
      if (!options.taille) options.taille = config.taille;
    }
    return PretraitementIRM.preparer(entree, options);
  }

  function softmax(logits, temperature) {
    const n = logits.length;
    let max = -Infinity;
    for (let i = 0; i < n; i++) if (logits[i] / temperature > max) max = logits[i] / temperature;
    const p = new Float32Array(n);
    let somme = 0;
    for (let i = 0; i < n; i++) {
      const e = Math.exp(logits[i] / temperature - max);
      p[i] = e;
      somme += e;
    }
    for (let i = 0; i < n; i++) p[i] /= somme;
    return p;
  }

  /* Asynchrone. entree : résultat de pretraiter, ou toute entrée acceptée par pretraiter
     (dans ce cas options facultatives en 2e argument).
     Renvoie { probas, classe, confiance, doute, cartes (Float32Array 512*49), logits }. */
  async function predire(entree, options) {
    if (!session) throw new Error(global.I18N.t('js_irm_erreur_non_charge'));
    const pre = entree && entree.tenseur ? entree : await pretraiter(entree, options);
    const t = config.taille;
    /* copie : en mode worker (proxy), le buffer est transféré au worker et serait vidé chez l'appelant */
    const sortie = await session.run({ image: new ort.Tensor('float32', pre.tenseur.slice(), [1, 3, t, t]) });
    const logits = Float32Array.from(sortie.logits.data);
    const cartes = Float32Array.from(sortie.cartes.data);
    const probas = softmax(logits, config.temperature);
    let classe = 0;
    for (let k = 1; k < probas.length; k++) if (probas[k] > probas[classe]) classe = k;
    const confiance = probas[classe];
    return {
      probas: probas,
      classe: classe,
      confiance: confiance,
      doute: confiance < config.seuil,
      cartes: cartes,
      logits: logits
    };
  }

  /* Carte 7 x 7 (Float32Array 49) : ReLU(somme_c fc[k][c] * cartes[c]) puis min-max sur [0, 1]. */
  function cam7(cartes, k) {
    const nc = config.fc_forme[1];
    const nn = COTE_CARTE * COTE_CARTE;
    const carte = new Float32Array(nn);
    for (let c = 0; c < nc; c++) {
      const w = fc[k * nc + c];
      const base = c * nn;
      for (let i = 0; i < nn; i++) carte[i] += w * cartes[base + i];
    }
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < nn; i++) {
      if (carte[i] < 0) carte[i] = 0;
      if (carte[i] < min) min = carte[i];
      if (carte[i] > max) max = carte[i];
    }
    const plage = max - min;
    for (let i = 0; i < nn; i++) carte[i] = plage > 0 ? (carte[i] - min) / plage : 0;
    return carte;
  }

  /* Agrandissement bilinéaire n x n -> taille x taille, convention align_corners=false. */
  function agrandir(carte, n, taille) {
    const sortie = new Float32Array(taille * taille);
    const echelle = n / taille;
    const idx = new Int32Array(taille), idx1 = new Int32Array(taille), frac = new Float32Array(taille);
    for (let i = 0; i < taille; i++) {
      let s = (i + 0.5) * echelle - 0.5;
      if (s < 0) s = 0;
      const i0 = Math.min(Math.floor(s), n - 1);
      idx[i] = i0;
      idx1[i] = Math.min(i0 + 1, n - 1);
      frac[i] = s - i0;
    }
    for (let y = 0; y < taille; y++) {
      const a = idx[y] * n, b = idx1[y] * n, fy = frac[y];
      for (let x = 0; x < taille; x++) {
        const fx = frac[x];
        const haut = carte[a + idx[x]] * (1 - fx) + carte[a + idx1[x]] * fx;
        const bas = carte[b + idx[x]] * (1 - fx) + carte[b + idx1[x]] * fx;
        sortie[y * taille + x] = haut * (1 - fy) + bas * fy;
      }
    }
    return sortie;
  }

  /* Carte d'activation de classe k, 224 x 224 dans [0, 1]. */
  function cam(cartes, k) {
    return agrandir(cam7(cartes, k), COTE_CARTE, TAILLE_CAM);
  }

  global.IRM = {
    charger: charger,
    pretraiter: pretraiter,
    predire: predire,
    cam: cam,
    cam7: cam7,
    softmax: softmax,
    get config() { return config; },
    get mode() { return mode; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
