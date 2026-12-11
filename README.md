# Tanguy Libert

**My portfolio as a Computer Science and machine learning engineering student, laid out like a set of technical drawings.**
Each project is a blueprint folder that opens onto a drawing sheet and its specification sheet.

🔗 **[tangilibrt.github.io](https://tangilibrt.github.io)**

The site is bilingual: English by default, French with `?lang=fr` or the EN | FR switch.


![Portfolio preview](img/portfolio_preview.png)

---

## My projects

| Folder | Project | Status |
|---|---|---|
| **PRJ-01** | [Handwritten digit recognition](https://tangilibrt.github.io/#prj-01): draw a digit, a CNN recognizes it live | ✅ Live |
| **PRJ-02** | [Autonomous landing with reinforcement learning](https://tangilibrt.github.io/#prj-02): preliminary design | 🛠️ In progress |
| **PRJ-03** | [Brain tumor MRI classification](https://tangilibrt.github.io/#prj-03/demo): a fine-tuned resnet18 classifies MRI slices in the browser, with Grad-CAM | ✅ Live |

## PRJ-01 at a glance

I wanted a demo that runs **entirely in the browser**: no server, no data sent anywhere.

```
280×280 drawing → bounding box → square → 20×20 → 28×28 → center of mass → normalization → CNN_GAP → softmax
```

- **Model**: I trained a CNN in PyTorch with 3 convolutions (32 / 64 / 256), BatchNorm and global average pooling: 169,450 parameters, 99.2% validation accuracy on MNIST.
- **Deployment**: I exported it to ONNX and run it with [onnxruntime-web](https://onnxruntime.ai/docs/tutorials/web/).
- **Preprocessing**: I rewrote it in JavaScript and checked against test cases that it matches my Python version to within 10⁻⁴.

## PRJ-03 at a glance

I fine-tuned an ImageNet resnet18 to classify brain MRI slices into 4 classes (glioma, meningioma, no tumor, pituitary), then shipped it as an in-browser demo with a class activation map and a "human review required" stamp below a calibrated confidence threshold.

- **Test macro-F1: 0.923** on 1,384 held-out images, evaluated once, after I had deduplicated the dataset and removed train/test leakage.
- **Tumor sensitivity: 0.938**, specificity 1.000.
- **Known limitation**: 72 tumors are predicted as "no tumor", often with high confidence. I traced it to a likely source bias in the dataset and chose to document it rather than tune on the test set.

The model runs with onnxruntime-web in fp16 (22.4 MB, downloaded only when you open the demo). I ported Pillow's grayscale conversion and Lanczos resampling to JavaScript, and a parity page checks 22 reference images against Python.

![Grad-CAM on correctly classified MRI slices](img/prj-03/gradcam_correctes.webp)

🔗 **[Try the demo](https://tangilibrt.github.io/#prj-03/demo)** (educational demo, not a medical device). Dataset: Brain Tumor MRI Dataset by Masoud Nickparvar (Kaggle, CC BY 4.0).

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

**Tests**: [localhost:8000/tests/](http://localhost:8000/tests/) compares the JavaScript preprocessing and predictions with the Python results for MNIST, and [localhost:8000/tests/irm.html](http://localhost:8000/tests/irm.html) does the same for the MRI model. Every case should pass.

## Structure

```
├── index.html              the desk, the folders and their content
├── css/bureau.css          all styles (blueprint paper, notepad, folders, animations)
├── js/
│   ├── bureau.js           folder opening, crosshair, title blocks
│   ├── pretraitement.js    MNIST preprocessing, ported from Python
│   ├── mnist.js            drawing, inference, display
│   ├── pretraitement_irm.js MRI preprocessing (Pillow grayscale and Lanczos, ported)
│   ├── irm.js              MRI model loading, inference, class activation map
│   └── demo_irm.js         MRI demo: gallery, upload, display
├── modele/
│   ├── cnngap_mnist.onnx   the exported MNIST model
│   ├── cnngap_mnist.json   its spec: input, output, normalization, score
│   ├── resnet18_irm.onnx   the MRI model (fp16), its .json spec and fc weights
│   └── galerie/            12 test MRI slices for the demo
├── img/prj-03/             PRJ-03 figures (WebP)
└── tests/                  Python ⇄ JavaScript verification pages
```

## Add a project

1. In `index.html`, duplicate a `.dossier` button and change `data-ouvre="prj-0X"`, the number and the label.
2. Duplicate an `<article class="contenu-projet" data-projet="prj-0X">` block inside `#vue-dossier`, with its drawing sheet (blue) and its spec sheet (notepad).
3. The link `https://tangilibrt.github.io/#prj-0X` opens the folder directly.

## Deployment

Repository `tangilibrt.github.io`, then **Settings → Pages → Deploy from a branch**, branch `main`, folder `/ (root)`. Every `git push` updates the site within a minute or two.

---

<sub>Fonts: Big Shoulders Stencil, IBM Plex Mono and Architects Daughter (Google Fonts).</sub>
