// Escape chances (greybody factors) for a massless scalar around a Schwarzschild black hole,
// used by the Hawking-radiation animation in assets/js/figures.js.
//
// In the tortoise coordinate x the radial equation is  psi'' + (w^2 - V_l(r)) psi = 0  with
//   V_l(r) = (1 - 2M/r) (l(l+1)/r^2 + 2M/r^3),   dr/dx = 1 - 2M/r.
// Start just outside the horizon with a purely ingoing wave psi = e^{-iwx} (transmitted amplitude 1),
// integrate outward with RK4, and split the far solution into in/out waves: psi = A e^{-iwx} + B e^{iwx}.
// The chance to get out is Gamma_l(w) = 1/|A|^2. Units: M = 1.
//
// Run from the site folder:  node tools/greybody.mjs   (prints the table pasted into figures.js)

const L_MAX = 3, W_MAX = 1.0, NW = 200;
const X0 = -60, X1 = 3000, H = 0.05;

function gamma(l, w) {
  const ll = l * (l + 1);
  const V = (r) => (1 - 2 / r) * (ll / (r * r) + 2 / (r * r * r));
  // r at x = X0 from x = r + 2 ln(r/2 - 1), with r - 2 tiny
  let r = 2 + 2 * Math.exp((X0 - 2) / 2);
  for (let k = 0; k < 30; k++) r = 2 + 2 * Math.exp((X0 - r) / 2);
  // state: r, psi (re, im), dpsi/dx (re, im)
  // psi = e^{-iwx} = cos - i sin,  dpsi/dx = -iw e^{-iwx} = -w sin - i w cos
  let y = [r, Math.cos(w * X0), -Math.sin(w * X0), -w * Math.sin(w * X0), -w * Math.cos(w * X0)];
  const f = (s) => {
    const q = V(s[0]) - w * w;
    return [1 - 2 / s[0], s[3], s[4], q * s[1], q * s[2]];
  };
  const add = (a, b, h) => a.map((v, i) => v + h * b[i]);
  let x = X0;
  while (x < X1) {
    const k1 = f(y), k2 = f(add(y, k1, H / 2)), k3 = f(add(y, k2, H / 2)), k4 = f(add(y, k3, H));
    y = y.map((v, i) => v + (H / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
    x += H;
  }
  // A e^{-iwx} = (i w psi - psi') / (2 i w)  ->  |A| = |i w psi - psi'| / (2w)
  const re = -w * y[2] - y[3], im = w * y[1] - y[4];
  const A2 = (re * re + im * im) / (4 * w * w);
  return 1 / A2;
}

const table = [];
for (let l = 0; l <= L_MAX; l++) {
  const row = [0];
  for (let i = 1; i <= NW; i++) row.push(+Math.min(1, gamma(l, (W_MAX * i) / NW)).toPrecision(4));
  table.push(row);
}
console.log(JSON.stringify({ wmax: W_MAX, n: NW, gamma: table }));
