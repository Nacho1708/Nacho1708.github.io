# Quasinormal-mode tracks for the "two SYK models, one link" animation (fig-link in assets/js/figures.js).
#
# Two identical SYK_q models at one temperature, joined by one Majorana link, conformal regime:
#   F(x) = Gamma(D - i x) / Gamma(1 - D - i x) = +- i / ghat,   x = omega / (2 pi T),
#   ghat = (Omega_star / 2 pi T)^(1 - 2D),   D = 1/q.
# Each root starts next to the thermal pole x_n = -i(n + D) at high T and is followed down in temperature
# by Newton's method on 1/F + i ghat (smooth where F has poles). Output: omega / Omega_star = theta x with
# theta = 2 pi T / Omega_star, for theta from 5 down to 0.1 and n = 0..3 (the mirror roots are -Re).
# Checks: q = 6, n = 0 ends at Omega_star e^{-i pi/4}; its damping has a minimum 0.637 Omega_star at theta = 1.33.
#
# Run:  ~/.venvs/cgpp/bin/python tools/syk_qnm_tracks.py > /tmp/syk.json   (needs mpmath; takes a few minutes)
import json, math
import mpmath as mp

mp.mp.dps = 25


def solve(D, g, x0):
    x = mp.mpc(x0)
    for _ in range(60):
        iF = mp.gamma(1 - D - 1j * x) / mp.gamma(D - 1j * x)
        H = iF + 1j * g
        dH = 1j * iF * (mp.digamma(D - 1j * x) - mp.digamma(1 - D - 1j * x))
        dx = H / dH
        x -= dx
        if abs(dx) < 1e-16 * (1 + abs(x)):
            return x
    raise ValueError('newton')


def track(D, n, lths):
    """Follow root n along log(theta) values lths (hot to cold), with adaptive substeps."""
    lt = lths[0]
    g = mp.e ** (-(1 - 2 * D) * lt)
    cn = (-1) ** n / (mp.factorial(n) * mp.gamma(1 - 2 * D - n))
    x = solve(D, g, -1j * (n + D) + cn * g)
    xprev = ltprev = None
    out = [complex(mp.e ** lt * x)]
    for target in lths[1:]:
        cur = lt
        while cur > target + 1e-12:
            h = cur - target
            while True:
                nxt = cur - h
                guess = x if xprev is None else x + (x - xprev) * (h / (ltprev - cur))
                try:
                    xn = solve(D, mp.e ** (-(1 - 2 * D) * nxt), guess)
                    if abs(xn - guess) < 0.05 * (1 + abs(x)):
                        break
                except ValueError:
                    pass
                h /= 2
                if h < 1e-7:
                    raise RuntimeError('stuck', D, n, cur)
            xprev, ltprev = x, cur
            x, cur = xn, nxt
        lt = cur
        out.append(complex(mp.e ** lt * x))
    return out


NT = 121
lo, hi = mp.log(0.1), mp.log(5)
lths = [hi - (hi - lo) * i / (NT - 1) for i in range(NT)]
pre = [mp.log(25) - (mp.log(25) - hi) * i / 20 for i in range(20)]  # start hotter for a good first guess
res = {'lt0': math.log(5), 'lt1': math.log(0.1), 'n': NT, 'q': {}}
for q, D in ((4, mp.mpf(1) / 4), (6, mp.mpf(1) / 6)):
    res['q'][str(q)] = [[[round(z.real, 3), round(z.imag, 3)] for z in track(D, n, pre + lths)[len(pre):]] for n in range(4)]
print(json.dumps(res, separators=(',', ':')))
