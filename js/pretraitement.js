/* Prétraitement d'un dessin 280×280 vers une entrée MNIST 28×28.
   Portage fidèle de notebooks/pretraitement.py : tableaux à plat, indice r * W + c. */
(function (global) {
  'use strict';

  /* Plus petit rectangle contenant les pixels > 0, fins EXCLUES. Image vide → null. */
  function boiteEnglobante(img, H, W) {
    let r0 = H, r1 = -1, c0 = W, c1 = -1;
    for (let r = 0; r < H; r++) {
      const base = r * W;
      for (let c = 0; c < W; c++) {
        if (img[base + c] > 0) {
          if (r < r0) r0 = r;
          if (r > r1) r1 = r;
          if (c < c0) c0 = c;
          if (c > c1) c1 = c;
        }
      }
    }
    if (r1 < 0) return null;
    return { r0: r0, r1: r1 + 1, c0: c0, c1: c1 + 1 };
  }

  /* Dessin recopié dans un carré n × n (n = plus grand côté), fond 0. */
  function carre(img, W, boite) {
    const h = boite.r1 - boite.r0;
    const w = boite.c1 - boite.c0;
    const n = Math.max(h, w);
    const dr = Math.floor((n - h) / 2);
    const dc = Math.floor((n - w) / 2);
    const donnees = new Uint8Array(n * n);
    for (let r = 0; r < h; r++) {
      const source = (boite.r0 + r) * W + boite.c0;
      const cible = (dr + r) * n + dc;
      for (let c = 0; c < w; c++) donnees[cible + c] = img[source + c];
    }
    return { donnees: donnees, n: n };
  }

  /* Réduction taille × taille par moyenne de zone. */
  function reduire(carreImg, taille) {
    taille = taille || 20;
    const n = carreImg.n;
    const src = carreImg.donnees;
    const sortie = new Float32Array(taille * taille);
    for (let i = 0; i < taille; i++) {
      const rDebut = Math.floor((i * n) / taille);
      const rFin = Math.max(rDebut + 1, Math.floor(((i + 1) * n) / taille));
      for (let j = 0; j < taille; j++) {
        const cDebut = Math.floor((j * n) / taille);
        const cFin = Math.max(cDebut + 1, Math.floor(((j + 1) * n) / taille));
        let somme = 0;
        for (let r = rDebut; r < rFin; r++) {
          const base = r * n;
          for (let c = cDebut; c < cFin; c++) somme += src[base + c];
        }
        sortie[i * taille + j] = somme / ((rFin - rDebut) * (cFin - cDebut));
      }
    }
    return sortie;
  }

  /* Placement du petit carré n × n au centre d'un taille × taille. */
  function placer(petit, n, taille) {
    taille = taille || 28;
    const gap = Math.floor((taille - n) / 2);
    const sortie = new Float32Array(taille * taille);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        sortie[(gap + r) * taille + gap + c] = petit[r * n + c];
      }
    }
    return sortie;
  }

  /* Arrondi demi au pair, comme round() de Python et numpy. */
  function arrondiPair(x) {
    const bas = Math.floor(x);
    const reste = x - bas;
    if (reste < 0.5) return bas;
    if (reste > 0.5) return bas + 1;
    return bas % 2 === 0 ? bas : bas + 1;
  }

  /* Décalage circulaire (np.roll) qui amène le centre de masse au centre. */
  function centrerMasse(img, taille) {
    taille = taille || 28;
    let total = 0, sommeR = 0, sommeC = 0;
    for (let r = 0; r < taille; r++) {
      for (let c = 0; c < taille; c++) {
        const v = img[r * taille + c];
        total += v;
        sommeR += v * r;
        sommeC += v * c;
      }
    }
    const dr = arrondiPair(taille / 2 - sommeR / total);
    const dc = arrondiPair(taille / 2 - sommeC / total);
    const sortie = new Float32Array(taille * taille);
    for (let r = 0; r < taille; r++) {
      const r2 = (((r + dr) % taille) + taille) % taille;
      for (let c = 0; c < taille; c++) {
        const c2 = (((c + dc) % taille) + taille) % taille;
        sortie[r2 * taille + c2] = img[r * taille + c];
      }
    }
    return sortie;
  }

  /* Chaîne complète : Uint8Array H×W (0 fond, 255 trait) → Float32Array(784), ou null si vide. */
  function preparer(img, H, W, mean, std) {
    H = H || 280;
    W = W || 280;
    if (mean === undefined) mean = 0.1307;
    if (std === undefined) std = 0.3081;
    const boite = boiteEnglobante(img, H, W);
    if (boite === null) return null;
    const c = carre(img, W, boite);
    const petit = reduire(c, 20);
    const place = placer(petit, 20, 28);
    const centre = centrerMasse(place, 28);
    // Mêmes opérations en simple précision que numpy (float32).
    const m = Math.fround(mean);
    const s = Math.fround(std);
    const sortie = new Float32Array(784);
    for (let i = 0; i < 784; i++) {
      const x = Math.fround(centre[i] / 255);
      sortie[i] = Math.fround(Math.fround(x - m) / s);
    }
    return sortie;
  }

  global.Pretraitement = {
    boiteEnglobante: boiteEnglobante,
    carre: carre,
    reduire: reduire,
    placer: placer,
    arrondiPair: arrondiPair,
    centrerMasse: centrerMasse,
    preparer: preparer
  };
})(typeof window !== 'undefined' ? window : globalThis);
