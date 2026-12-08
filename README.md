# Tanguy Libert

**My portfolio as a Computer Science and machine learning engineering student, laid out like a set of technical drawings.**
Each project is a blueprint folder that opens onto a drawing sheet and its specification sheet.

🔗 **[tangilibrt.github.io](https://tangilibrt.github.io)**


![Portfolio preview](img/portfolio_preview.png)

---

## My projects

| Folder | Project | Status |
|---|---|---|
| **PRJ-01** | [Handwritten digit recognition](https://tangilibrt.github.io/#prj-01): draw a digit, a CNN recognizes it live | ✅ Live |
| **PRJ-02** | [Autonomous landing with reinforcement learning](https://tangilibrt.github.io/#prj-02): preliminary design | 🛠️ In progress |
| **PRJ-03** | Reserved | ⏳ Coming soon |

## PRJ-01 at a glance

I wanted a demo that runs **entirely in the browser**: no server, no data sent anywhere.

```
280×280 drawing → bounding box → square → 20×20 → 28×28 → center of mass → normalization → CNN_GAP → softmax
```

- **Model**: I trained a CNN in PyTorch with 3 convolutions (32 / 64 / 256), BatchNorm and global average pooling: 169,450 parameters, 99.2% validation accuracy on MNIST.
- **Deployment**: I exported it to ONNX and run it with [onnxruntime-web](https://onnxruntime.ai/docs/tutorials/web/).
- **Preprocessing**: I rewrote it in JavaScript and checked against test cases that it matches my Python version to within 10⁻⁴.

## Stack

I wrote everything in **vanilla** HTML, CSS and JavaScript: no framework, no build step. The site is hosted on GitHub Pages.

![Digit Detector Preview](img/digit_preview.png)

---

## Run locally

```bash
python -m http.server 8000
```

Then open [localhost:8000](http://localhost:8000).
A server is required: when opened directly from `file://`, the browser refuses to load the model.

**Tests**: [localhost:8000/tests/](http://localhost:8000/tests/) compares the JavaScript preprocessing and predictions with the Python results. Every case should pass.

## Structure

```
├── index.html              the desk, the folders and their content
├── css/bureau.css          all styles (blueprint paper, notepad, folders, animations)
├── js/
│   ├── bureau.js           folder opening, crosshair, title blocks
│   ├── pretraitement.js    MNIST preprocessing, ported from Python
│   └── mnist.js            drawing, inference, display
├── modele/
│   ├── cnngap_mnist.onnx   the exported model
│   └── cnngap_mnist.json   its spec: input, output, normalization, score
└── tests/                  Python ⇄ JavaScript verification page
```

## Add a project

1. In `index.html`, duplicate a `.dossier` button and change `data-ouvre="prj-0X"`, the number and the label.
2. Duplicate an `<article class="contenu-projet" data-projet="prj-0X">` block inside `#vue-dossier`, with its drawing sheet (blue) and its spec sheet (notepad).
3. The link `https://tangilibrt.github.io/#prj-0X` opens the folder directly.

## Deployment

Repository `tangilibrt.github.io`, then **Settings → Pages → Deploy from a branch**, branch `main`, folder `/ (root)`. Every `git push` updates the site within a minute or two.

---

<sub>Fonts: Big Shoulders Stencil, IBM Plex Mono and Architects Daughter (Google Fonts).</sub>
