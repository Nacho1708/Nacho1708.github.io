# Personal website

A single-page academic site: `index.html` plus the `assets/` folder. No build step and no framework, so it runs on any static host.

## Preview it on your Mac

```bash
python3 -m http.server 8765 --directory personal-website
```

Then open http://localhost:8765.

## Still to fill in

Search `index.html` for `TODO`. On the live site the unfinished placeholders (dashed chips, empty photo slots) are hidden by the CSS rule marked "public build"; a link chip shows once you change its `<span class="chip todo">` to `<a class="chip" href="...">`, and a photo slot shows once it contains an `<img>`.

- Portrait: save a square photo as `assets/portrait.jpg`. Then swap the `.portrait` div in the hero for the `<img>` tag in the comment next to it.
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

Remember to point the "Personal Website" link in your CV at https://nacho1708.github.io.
