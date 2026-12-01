# Personal website

A single-page academic site: `index.html` plus the `assets/` folder. No build step and no framework, so it runs on any static host.

## Preview it on your Mac

```bash
python3 -m http.server 8765 --directory personal-website
```

Then open http://localhost:8765.

## Formulas

Math is pre-rendered with KaTeX, so readers never see raw TeX and the page needs no JavaScript for it.
Write a formula in `index.html` as `<m>\Gamma = 2\pi T\delta</m>` (inline) or `<md>m^2L^2 = \Delta(\Delta-d)</md>` (display), then run, from this folder:

```bash
node tools/render-math.mjs
```

The script expands the shorthand and fills in the rendered HTML (it is safe to run again; to change a formula, edit its `data-tex` attribute and rerun). KaTeX itself is installed outside the repository, in `~/.venvs/site-node` (`npm install katex@0.16.11` there); the stylesheet and fonts are copied into `assets/katex/`.

## Animations

The ten animations live in `assets/js/figures.js`, one block per `<figure class="anim" id="fig-...">`: the optical-depth bounce (`fig-bounce`), quasinormal modes against the coupling (`fig-poles`), the pick-a-bath explorer (`fig-baths`: infinite or ring, cold or hot, point or full contact; echo and spectral density computed from the paper's formulas with Δ = 5/4), two black holes equalizing (`fig-twobh`), what curvature does to particle production (`fig-curv`: the curvature factor E = (particles)_curved/(particles)_flat against k/a0H0 for closed, flat and open universes, with |Ω_K| and mass sliders; the table of E for 9 masses comes from the data of the CGPP closed/open draft in `CGPP_closed_open/data`, built by a scratch script from the `spectra_*.npz` files and the paper's de Sitter formulas, and pasted into the figure), the paraparticle label stack (`fig-stack`, the reservoir model from the pSYK notes), the gravity side of the paraparticle model (`fig-gauss`: Gauss's law with words on a radial lattice, from notes 2, Steps 16–18; qualitative), the dwarf-galaxy halo (`fig-halo`, degenerate core radius ∝ (p)^(-2/3) m^(-8/3), so m_min ∝ p^(-1/4)), two SYK models joined by one link (`fig-link`: quasinormal modes of the conformal equation Γ(Δ−ix)/Γ(1−Δ−ix) = ±i/ĝ, ĝ = (Ω*/2πT)^(1−2Δ), tracked from 2πT/Ω* = 5 down to 0.1 for q = 4 and 6 by `tools/syk_qnm_tracks.py` (needs mpmath) and pasted into the figure), plus the Hawking-radiation project card under Earlier projects (`fig-hawking`: waves leave the horizon with a thermal distribution at T = 1/8πM and get over the potential hill with the greybody factor of the round wave; the escape chances for ℓ = 0, 1, 2 are tabulated by `node tools/greybody.mjs` and pasted into the figure). Each one runs only while it is on screen, starts paused for readers who ask for reduced motion, and follows the light/dark theme. Text that changes with a figure's buttons is pre-rendered in the HTML and swapped with `data-when`. The hero disk is in the inline script at the end of `index.html`.

## Still to fill in

Search `index.html` for `TODO`. On the live site the unfinished placeholders (dashed chips, empty photo slots) are hidden by the CSS rule marked "public build"; a link chip shows once you change its `<span class="chip todo">` to `<a class="chip" href="...">`, and a photo slot shows once it contains an `<img>`.

- Photos for the engineering cards and the three photo slots under "Beyond physics".
- Links:
  - GitHub, for the HaPPY code simulation and the Klein–Gordon solver
  - the Chico Ciencia YouTube channel
  - COLL 166 lecture notes
  - your senior thesis PDF
  - ORCID and Google Scholar
- Half Ironman: the race name and date, and a training log if you keep one.

## Publishing

Live at https://nacho1708.github.io (GitHub Pages, repository `Nacho1708/Nacho1708.github.io`, branch `main`, folder `/`). To update the site, commit and push changes in this folder; Pages redeploys within a minute or two.

The CV in `assets/` is the 30 Nov 2026 version, which links back to this site. When the CV changes, copy the new PDF over `assets/Ignacio_Quiroz_Vargas_CV.pdf`.
