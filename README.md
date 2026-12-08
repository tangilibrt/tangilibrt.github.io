# Portfolio de Tanguy Libert (site statique)

HTML, CSS et JS vanilla, sans framework ni build. Thème « bureau d'études » : des dossiers blueprint qui s'ouvrent sur une planche (démo) et une fiche de spécifications (bloc-notes). La démo MNIST tourne entièrement dans le navigateur avec onnxruntime-web.

## Arborescence

```
index.html
css/bureau.css
js/bureau.js
js/pretraitement.js
js/mnist.js
modele/cnngap_mnist.onnx
modele/cnngap_mnist.json
tests/index.html
tests/tests.js
tests/cas_test.json
.nojekyll
README.md
```

## Déploiement sur GitHub Pages

1. Créer un dépôt public nommé `<pseudo>.github.io` (ici `tangilibrt.github.io`).
2. Copier dans ce dépôt tous les fichiers de l'arborescence ci-dessus.
3. Ajouter le modèle exporté dans `modele/` (`cnngap_mnist.onnx` et `cnngap_mnist.json`).
4. `git add . && git commit -m "Site" && git push origin main`.
5. Sur GitHub : Settings > Pages > Source : "Deploy from a branch", branche `main`, dossier `/ (root)`. Le site est servi sur `https://<pseudo>.github.io/`.

## Lancement local

```
python -m http.server 8000
```

Puis ouvrir http://localhost:8000/ (l'ouverture directe en `file://` ne permet pas de charger le modèle).

## Tests

Ouvrir http://localhost:8000/tests/index.html pour exécuter les tests du prétraitement et du modèle.

## Notes

- Les coordonnées de contact (GitHub, LinkedIn, mail) et le bloc caractéristiques sont des placeholders marqués `À PERSONNALISER` dans `index.html`.
- Choix par défaut : date des cartouches = date du jour du visiteur, révision "A", pas de page de mentions légales ni de mode sombre/clair.
- Le dossier de ce site contient uniquement la vitrine ; `pretraitement.js`, `mnist.js`, `tests/` et `modele/` sont fournis séparément.

## Ajouter un projet

1. Dans `index.html`, copier un bouton `.dossier` (section « Les dossiers ») et changer `data-ouvre="prj-0X"`, le numéro et l'étiquette.
2. Copier un bloc `<article class="contenu-projet" data-projet="prj-0X">` dans `#vue-dossier`, avec sa planche (feuille bleue) et sa fiche (bloc-notes).
3. Le lien direct `https://<pseudo>.github.io/#prj-0X` ouvre le dossier.

Les textes à adapter sont signalés par des commentaires `À PERSONNALISER` dans `index.html`.
