/* Prétraitement IRM : portage fidèle de src/donnees.py (gris, recadrage, carré, LANCZOS de Pillow).
   Le redimensionnement reproduit libImaging/Resample.c en 8 bits (coefficients en virgule fixe,
   écrêtage après chaque passe) pour obtenir les mêmes uint8 que Pillow. Tableaux à plat, indice y * W + x. */
(function (global) {
  'use strict';

  const PRECISION_BITS = 32 - 8 - 2;
  const SEUIL_BORDURE = 10;
  const TAILLE = 224;
  const MOYENNE = [0.485, 0.456, 0.406];
  const ECART = [0.229, 0.224, 0.225];

  /* Image.convert("L") de Pillow (rgb2l, virgule fixe). rgba : Uint8Array ou Uint8ClampedArray. */
  function gris(rgba, w, h) {
    const sortie = new Uint8Array(w * h);
    for (let i = 0; i < sortie.length; i++) {
      const p = i * 4;
      sortie[i] = (rgba[p] * 19595 + rgba[p + 1] * 38470 + rgba[p + 2] * 7471 + 0x8000) >> 16;
    }
    return sortie;
  }

  /* Boîte englobante des pixels > seuil ; aucun pixel : image inchangée. */
  function recadrer(img, w, h, seuil) {
    if (seuil === undefined) seuil = SEUIL_BORDURE;
    let x0 = w, x1 = -1, y0 = h, y1 = -1;
    for (let y = 0; y < h; y++) {
      const base = y * w;
      for (let x = 0; x < w; x++) {
        if (img[base + x] > seuil) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return { donnees: img, w: w, h: h };
    const nw = x1 - x0 + 1, nh = y1 - y0 + 1;
    const sortie = new Uint8Array(nw * nh);
    for (let y = 0; y < nh; y++) {
      const source = (y0 + y) * w + x0;
      sortie.set(img.subarray(source, source + nw), y * nw);
    }
    return { donnees: sortie, w: nw, h: nh };
  }

  /* Carré de côté max(w, h), fond noir, image collée en ((n - w) // 2, (n - h) // 2). */
  function carre(img, w, h) {
    const n = Math.max(w, h);
    const dx = Math.floor((n - w) / 2), dy = Math.floor((n - h) / 2);
    const sortie = new Uint8Array(n * n);
    for (let y = 0; y < h; y++) {
      sortie.set(img.subarray(y * w, y * w + w), (dy + y) * n + dx);
    }
    return { donnees: sortie, w: n, h: n };
  }

  /* ---------- Lanczos de Pillow (Resample.c) ---------- */

  function sinc(x) {
    if (x === 0) return 1.0;
    x = x * Math.PI;
    return Math.sin(x) / x;
  }

  function lanczos(x) {
    if (-3.0 <= x && x < 3.0) return sinc(x) * sinc(x / 3);
    return 0.0;
  }

  /* precompute_coeffs + normalize_coeffs_8bpc : renvoie { ksize, bornes (Int32Array), coefs (Int32Array) }. */
  function coefficients(tailleEntree, tailleSortie) {
    const echelle = tailleEntree / tailleSortie;
    const echelleFiltre = Math.max(echelle, 1.0);
    const support = 3.0 * echelleFiltre;
    const ksize = Math.ceil(support) * 2 + 1;
    const bornes = new Int32Array(tailleSortie * 2);
    const coefs = new Int32Array(tailleSortie * ksize);
    const reel = new Float64Array(ksize);
    const ss = 1.0 / echelleFiltre;
    const un = 1 << PRECISION_BITS;
    for (let xx = 0; xx < tailleSortie; xx++) {
      const centre = (xx + 0.5) * echelle;
      let xmin = Math.trunc(centre - support + 0.5);
      if (xmin < 0) xmin = 0;
      let xmax = Math.trunc(centre + support + 0.5);
      if (xmax > tailleEntree) xmax = tailleEntree;
      xmax -= xmin;
      reel.fill(0);
      let ww = 0.0;
      for (let x = 0; x < xmax; x++) {
        const w = lanczos((x + xmin - centre + 0.5) * ss);
        reel[x] = w;
        ww += w;
      }
      for (let x = 0; x < xmax; x++) {
        if (ww !== 0.0) reel[x] /= ww;
        const v = reel[x];
        coefs[xx * ksize + x] = v < 0 ? Math.trunc(-0.5 + v * un) : Math.trunc(0.5 + v * un);
      }
      bornes[xx * 2] = xmin;
      bornes[xx * 2 + 1] = xmax;
    }
    return { ksize: ksize, bornes: bornes, coefs: coefs };
  }

  function ecreter(v) {
    const r = v >> PRECISION_BITS;
    return r < 0 ? 0 : (r > 255 ? 255 : r);
  }

  /* Redimensionne un gris 8 bits w x h vers tw x th (horizontal d'abord, puis vertical). */
  function redimensionner(img, w, h, tw, th) {
    if (w === tw && h === th) return Uint8Array.from(img);
    const besoinH = w !== tw, besoinV = h !== th;
    const ch = coefficients(w, tw);
    const cv = coefficients(h, th);
    let source = img, sw = w;
    let premiere = 0;
    if (besoinH) {
      /* Lignes nécessaires à la passe verticale (ou toutes si pas de passe verticale). */
      let derniere = h;
      if (besoinV) {
        premiere = cv.bornes[0];
        derniere = cv.bornes[th * 2 - 2] + cv.bornes[th * 2 - 1];
      }
      const nl = derniere - premiere;
      const temp = new Uint8Array(nl * tw);
      for (let yy = 0; yy < nl; yy++) {
        const ligne = (yy + premiere) * w;
        for (let xx = 0; xx < tw; xx++) {
          const xmin = ch.bornes[xx * 2], n = ch.bornes[xx * 2 + 1];
          const k = xx * ch.ksize;
          let s = 1 << (PRECISION_BITS - 1);
          for (let x = 0; x < n; x++) s += img[ligne + xmin + x] * ch.coefs[k + x];
          temp[yy * tw + xx] = ecreter(s);
        }
      }
      source = temp;
      sw = tw;
    }
    if (!besoinV) return source;
    const decalage = besoinH ? premiere : 0;
    const sortie = new Uint8Array(tw * th);
    for (let yy = 0; yy < th; yy++) {
      const ymin = cv.bornes[yy * 2] - decalage, n = cv.bornes[yy * 2 + 1];
      const k = yy * cv.ksize;
      for (let xx = 0; xx < tw; xx++) {
        let s = 1 << (PRECISION_BITS - 1);
        for (let y = 0; y < n; y++) s += source[(ymin + y) * sw + xx] * cv.coefs[k + y];
        sortie[yy * tw + xx] = ecreter(s);
      }
    }
    return sortie;
  }

  /* Gris 224 uint8 -> Float32Array(3 * 224 * 224) normalisé ImageNet, NCHW. */
  function versTenseur(gris224, mean, std, taille) {
    mean = mean || MOYENNE;
    std = std || ECART;
    taille = taille || TAILLE;
    const n = taille * taille;
    const t = new Float32Array(3 * n);
    for (let c = 0; c < 3; c++) {
      const m = mean[c], s = std[c];
      for (let i = 0; i < n; i++) t[c * n + i] = (gris224[i] / 255 - m) / s;
    }
    return t;
  }

  /* Chaîne complète à partir de pixels RGBA bruts. Synchrone.
     options : { dejaPretraitee, seuil_bordure, taille, mean, std }.
     Renvoie { tenseur, image224 (ImageData gris), gris224 }. */
  function depuisRGBA(rgba, w, h, options) {
    options = options || {};
    const taille = options.taille || TAILLE;
    let g = gris(rgba, w, h);
    let gris224;
    if (options.dejaPretraitee) {
      if (w !== taille || h !== taille) {
        throw new Error('image déjà prétraitée attendue en ' + taille + ' x ' + taille + ' (reçu ' + w + ' x ' + h + ')');
      }
      gris224 = g;
    } else {
      const r = recadrer(g, w, h, options.seuil_bordure);
      const c = carre(r.donnees, r.w, r.h);
      gris224 = redimensionner(c.donnees, c.w, c.h, taille, taille);
    }
    const rgba224 = new Uint8ClampedArray(taille * taille * 4);
    for (let i = 0; i < gris224.length; i++) {
      rgba224[i * 4] = rgba224[i * 4 + 1] = rgba224[i * 4 + 2] = gris224[i];
      rgba224[i * 4 + 3] = 255;
    }
    const image224 = typeof ImageData !== 'undefined'
      ? new ImageData(rgba224, taille, taille)
      : { data: rgba224, width: taille, height: taille };
    return {
      tenseur: versTenseur(gris224, options.mean, options.std, taille),
      image224: image224,
      gris224: gris224
    };
  }

  /* RGBA brut d'un ImageData, ImageBitmap, Blob/File ou canvas. Asynchrone (navigateur). */
  async function lirePixels(entree) {
    if (entree && entree.data && entree.width && entree.height) {
      return { rgba: entree.data, w: entree.width, h: entree.height };
    }
    let bitmap = entree;
    let aFermer = false;
    if (typeof Blob !== 'undefined' && entree instanceof Blob) {
      bitmap = await createImageBitmap(entree, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      aFermer = true;
    }
    const w = bitmap.width, h = bitmap.height;
    const toile = typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(w, h)
      : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = toile.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
    ctx.drawImage(bitmap, 0, 0);
    const donnees = ctx.getImageData(0, 0, w, h);
    if (aFermer && bitmap.close) bitmap.close();
    return { rgba: donnees.data, w: w, h: h };
  }

  /* Asynchrone : accepte ImageData, ImageBitmap, Blob, canvas. */
  async function preparer(entree, options) {
    const p = await lirePixels(entree);
    return depuisRGBA(p.rgba, p.w, p.h, options);
  }

  global.PretraitementIRM = {
    gris: gris,
    recadrer: recadrer,
    carre: carre,
    coefficients: coefficients,
    redimensionner: redimensionner,
    versTenseur: versTenseur,
    depuisRGBA: depuisRGBA,
    preparer: preparer,
    MOYENNE: MOYENNE,
    ECART: ECART
  };
})(typeof window !== 'undefined' ? window : globalThis);
