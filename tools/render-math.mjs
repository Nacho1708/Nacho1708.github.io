// Pre-renders every formula in index.html with KaTeX, so the page needs no JavaScript for math.
//
// Write a formula as <m>\Gamma = 2\pi T\delta</m> (inline) or <md>m^2L^2 = \Delta(\Delta-d)</md> (display).
// The script turns that into
//   <span class="m" data-tex="\Gamma = 2\pi T\delta">...KaTeX HTML...</span><!--/m-->
// Run it from the site folder (personal-website/):
//   node tools/render-math.mjs
// The script fills in (or refreshes) the HTML between the opening tag and <!--/m-->.
// It is safe to run again after editing a data-tex attribute.
//
// KaTeX lives outside the repository: npm install katex@0.16.11 in ~/.venvs/site-node
// (or set KATEX_DIR). The CSS and fonts are copied into assets/katex/.

import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';

const katexDir = process.env.KATEX_DIR || join(homedir(), '.venvs/site-node/node_modules/katex');
const require = createRequire(import.meta.url);
const katex = require(katexDir);

const file = new URL('../index.html', import.meta.url);
let html = readFileSync(file, 'utf8');

const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const escape = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Shorthand for writing: <m>raw TeX</m> (inline) and <md>raw TeX</md> (display).
// It is expanded into the attribute form above, so the TeX may contain < and > as typed.
html = html.replace(/<m>([\s\S]*?)<\/m>/g, (all, tex) => `<span class="m" data-tex="${escape(tex)}"></span><!--/m-->`);
html = html.replace(/<md>([\s\S]*?)<\/md>/g, (all, tex) => `<span class="m md" data-tex="${escape(tex)}"></span><!--/m-->`);

const re =/(<span class="(m(?: [\w-]+)*)" data-tex="([^"]*)"[^>]*>)([\s\S]*?)(<\/span><!--\/m-->)/g;

let count = 0;
html = html.replace(re, (all, open, cls, tex, _old, close) => {
  const display = /\bmd\b/.test(cls);
  const out = katex.renderToString(unescape(tex), {
    displayMode: display,
    throwOnError: true,
    output: 'htmlAndMathml',
    strict: 'warn',
  });
  count++;
  return open + out + close;
});

writeFileSync(file, html);
console.log(`rendered ${count} formulas`);
