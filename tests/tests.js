/* Compare preparer (JS) et les probabilités (onnxruntime-web) aux références Python. */
(function () {
  'use strict';

  const SEUIL = 1e-4;
  const corps = document.getElementById('cas');
  const bilan = document.getElementById('bilan');

  function aplatir(matrice) {
    return matrice.flat();
  }

  function cellule(ligne, texte, classe) {
    const td = document.createElement('td');
    td.textContent = texte;
    if (classe) td.className = classe;
    ligne.appendChild(td);
    return td;
  }

  /* Écart max absolu et premier indice au-delà du seuil (-1 si aucun). */
  function comparer(obtenu, attendu) {
    let ecart = 0, premier = -1;
    for (let i = 0; i < attendu.length; i++) {
      const d = Math.abs(obtenu[i] - attendu[i]);
      if (d > ecart) ecart = d;
      if (premier < 0 && !(d <= SEUIL)) premier = i;
    }
    return { ecart: ecart, premier: premier };
  }

  async function lancer() {
    const config = await Mnist.charger('../');
    const reponse = await fetch('cas_test.json');
    if (!reponse.ok) throw new Error('fichier absent : tests/cas_test.json (HTTP ' + reponse.status + ')');
    const cas = await reponse.json();
    let echecs = 0;

    for (const c of cas) {
      const brut = Uint8Array.from(aplatir(c.brut));
      const attendu = aplatir(c.prepare);
      const prepare = Pretraitement.preparer(brut, 280, 280, config.mean, config.std);
      const ligne = document.createElement('tr');
      cellule(ligne, c.nom);
      let ok = true;
      let detail = '';

      if (prepare === null) {
        ok = false;
        detail = 'preparer a renvoyé null';
        cellule(ligne, '–', 'nombre');
        cellule(ligne, '–', 'nombre');
      } else {
        const a = comparer(prepare, attendu);
        const probas = await Mnist.predire(prepare);
        const b = comparer(probas, c.probas);
        cellule(ligne, a.ecart.toExponential(2), 'nombre');
        cellule(ligne, b.ecart.toExponential(2), 'nombre');
        if (a.premier >= 0) {
          ok = false;
          const r = Math.floor(a.premier / 28), col = a.premier % 28;
          detail = 'preparer : premier pixel différent (r=' + r + ', c=' + col + ') JS=' +
            prepare[a.premier] + ' Python=' + attendu[a.premier];
        } else if (b.premier >= 0) {
          ok = false;
          detail = 'probas : classe ' + b.premier + ' JS=' + probas[b.premier] +
            ' Python=' + c.probas[b.premier];
        }
      }

      if (!ok) echecs++;
      cellule(ligne, ok ? 'OK' : 'ÉCHEC', ok ? 'ok' : 'echec');
      cellule(ligne, detail);
      ligne.dataset.resultat = ok ? 'ok' : 'echec';
      corps.appendChild(ligne);
    }

    bilan.dataset.etat = echecs === 0 ? 'ok' : 'echec';
    bilan.className = echecs === 0 ? 'ok' : 'echec';
    bilan.textContent = echecs === 0
      ? 'TOUS LES CAS OK (' + cas.length + '/' + cas.length + ')'
      : echecs + ' ÉCHEC(S) sur ' + cas.length + ' cas';
  }

  lancer().catch(function (erreur) {
    console.error(erreur);
    bilan.dataset.etat = 'erreur';
    bilan.className = 'echec';
    bilan.textContent = 'ERREUR : ' + erreur.message;
  });
})();
