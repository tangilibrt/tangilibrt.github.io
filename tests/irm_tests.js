/* Parité JS contre Python pour la démo IRM : prétraitement, classe, probabilités calibrées, CAM 7x7.
   Les références viennent de tests/irm_reference.json. Toute la lecture de ce fichier passe par
   adapter() : c'est la seule fonction à corriger si les noms de champs diffèrent. */
(function () {
  'use strict';

  const SEUIL_TENSEUR_BRUTE = 0.02;
  const SEUIL_TENSEUR_GALERIE = 1e-3;
  const SEUIL_PROBAS = 0.01;
  const SEUIL_PEARSON = 0.99;
  const SEUIL_GRIS_BRUTE = 2;

  const corps = document.getElementById('cas');
  const bilan = document.getElementById('bilan');
  const progres = document.getElementById('progres');

  /* ---- Adaptation du JSON de référence (à ajuster au format réel) ---- */
  function premier(objet, noms) {
    for (const n of noms) if (objet && objet[n] !== undefined && objet[n] !== null) return objet[n];
    return undefined;
  }

  function adapter(json) {
    const liste = Array.isArray(json) ? json : premier(json, ['images', 'entrees', 'cas', 'echantillons']);
    const indices = Array.isArray(json) ? null
      : premier(json, ['positions_plates_tenseur', 'indices_tenseur', 'indices']);
    const indicesGris = Array.isArray(json) ? null
      : premier(json, ['positions_plates_gris224', 'indices_gris', 'positions_gris']);
    return liste.map(function (e) {
      const t = premier(e, ['tenseur']) || {};
      const g = premier(e, ['gris', 'gris224', 'image_grise', 'gris_224']);
      return {
        fichier: premier(e, ['fichier', 'chemin', 'image']),
        type: premier(e, ['type']),
        classeVraie: premier(e, ['vraie_classe', 'classe_vraie', 'label']),
        classePredite: premier(e, ['classe_predite', 'classe', 'prediction', 'pred']),
        tenseur: {
          moyenne: premier(t, ['moyenne', 'mean']),
          valeurs: premier(t, ['valeurs', 'echantillon', 'values']),
          indices: indices
        },
        probas: premier(e, ['probas', 'probas_calibrees', 'probabilites']),
        cam: premier(e, ['cam', 'cam7', 'cam_7x7']),
        gris: g ? { moyenne: premier(g, ['moyenne', 'mean']), valeurs: premier(g, ['valeurs', 'echantillon']), indices: indicesGris } : null
      };
    });
  }

  /* ---- Outils ---- */
  function cellule(ligne, texte, classe) {
    const td = document.createElement('td');
    td.textContent = texte;
    if (classe) td.className = classe;
    ligne.appendChild(td);
    return td;
  }

  function cellOk(ligne, texte, ok) {
    return cellule(ligne, texte + (ok ? ' OK' : ' ÉCHEC'), ok ? 'nombre ok' : 'nombre echec');
  }

  function moyenneTableau(a) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i];
    return s / a.length;
  }

  function ecartMoyen(obtenu, attendu) {
    let s = 0;
    for (let i = 0; i < attendu.length; i++) s += Math.abs(obtenu[i] - attendu[i]);
    return s / attendu.length;
  }

  function pearson(a, b) {
    const ma = moyenneTableau(a), mb = moyenneTableau(b);
    let sab = 0, saa = 0, sbb = 0;
    for (let i = 0; i < a.length; i++) {
      sab += (a[i] - ma) * (b[i] - mb);
      saa += (a[i] - ma) * (a[i] - ma);
      sbb += (b[i] - mb) * (b[i] - mb);
    }
    if (saa === 0 || sbb === 0) return saa === sbb ? 1 : 0;
    return sab / Math.sqrt(saa * sbb);
  }

  function indiceClasse(c, classes) {
    return typeof c === 'number' ? c : classes.indexOf(c);
  }

  async function lireImage(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('image absente : ' + url + ' (HTTP ' + r.status + ')');
    return r.blob();
  }

  async function lancer() {
    progres.textContent = 'Chargement du modèle…';
    const config = await IRM.charger('../modele/', function (p) {
      progres.textContent = 'Modèle : ' + (p.recu / 1048576).toFixed(1) + ' Mo' +
        (p.total ? ' / ' + (p.total / 1048576).toFixed(1) + ' Mo' : '');
    });
    progres.textContent = 'Mode de calcul : ' + IRM.mode;
    const rep = await fetch('irm_reference.json');
    if (!rep.ok) throw new Error('fichier absent : tests/irm_reference.json (HTTP ' + rep.status + ')');
    const entrees = adapter(await rep.json());
    let nbOk = 0;

    for (const e of entrees) {
      const ligne = document.createElement('tr');
      cellule(ligne, String(e.fichier).split('/').pop());
      cellule(ligne, e.type);
      let ok = true;
      let detail = '';
      try {
        const galerie = e.type === 'galerie';
        const blob = await lireImage(e.fichier);
        const pre = await IRM.pretraiter(blob, { dejaPretraitee: galerie });
        const res = await IRM.predire(pre);

        /* tenseur : 20 valeurs échantillonnées + moyenne */
        const idx = e.tenseur.indices;
        const obtenu = idx.map(function (i) { return pre.tenseur[i]; });
        obtenu.push(moyenneTableau(pre.tenseur));
        const attendu = e.tenseur.valeurs.concat([e.tenseur.moyenne]);
        const ecT = ecartMoyen(obtenu, attendu);
        const okT = ecT < (galerie ? SEUIL_TENSEUR_GALERIE : SEUIL_TENSEUR_BRUTE);
        cellOk(ligne, ecT.toExponential(2), okT);

        const classes = IRM.config.classes;
        const attenduClasse = indiceClasse(e.classePredite, classes);
        const okC = res.classe === attenduClasse;
        cellOk(ligne, classes[res.classe], okC);

        let ecP = 0;
        for (let k = 0; k < e.probas.length; k++) ecP = Math.max(ecP, Math.abs(res.probas[k] - e.probas[k]));
        const okP = ecP < SEUIL_PROBAS;
        cellOk(ligne, ecP.toExponential(2), okP);

        const r = pearson(IRM.cam7(res.cartes, attenduClasse), e.cam);
        const okR = r > SEUIL_PEARSON;
        cellOk(ligne, r.toFixed(4), okR);

        let okG = true;
        if (e.gris && e.gris.valeurs) {
          const g = e.gris.indices
            ? e.gris.indices.map(function (p) { return pre.gris224[Array.isArray(p) ? p[0] * 224 + p[1] : p]; })
            : null;
          if (g) {
            g.push(moyenneTableau(pre.gris224));
            const ecG = ecartMoyen(g, e.gris.valeurs.concat([e.gris.moyenne]));
            okG = ecG < SEUIL_GRIS_BRUTE;
            cellOk(ligne, ecG.toFixed(2), okG);
          } else {
            cellule(ligne, 'indices gris absents', 'nombre');
          }
        } else {
          cellule(ligne, '–', 'nombre');
        }
        ok = okT && okC && okP && okR && okG;
      } catch (erreur) {
        console.error(erreur);
        ok = false;
        detail = erreur.message;
        while (ligne.children.length < 7) cellule(ligne, '–', 'nombre');
      }
      if (ok) nbOk++;
      cellule(ligne, ok ? 'OK' : 'ÉCHEC', ok ? 'ok' : 'echec');
      cellule(ligne, detail);
      ligne.dataset.resultat = ok ? 'ok' : 'echec';
      corps.appendChild(ligne);
    }

    const tout = nbOk === entrees.length;
    bilan.dataset.etat = tout ? 'ok' : 'echec';
    bilan.className = tout ? 'ok' : 'echec';
    bilan.textContent = nbOk + ' / ' + entrees.length + ' OK';
  }

  lancer().catch(function (erreur) {
    console.error(erreur);
    bilan.dataset.etat = 'erreur';
    bilan.className = 'echec';
    bilan.textContent = 'ERREUR : ' + erreur.message;
  });
})();
