import { HALF, PERIMETER, course } from './track.mjs';
// Original procedural circuit paint and skyline. The seeded patterns are purely visual.
const tau = 2 * Math.PI;
function surface(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d', { alpha: false });
  let seed = 2817;
  const rng = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const box = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const txt = (s, x, y, size, c, font = 'italic 900') => {
    g.fillStyle = c;
    g.font = font + ' ' + size + 'px Arial,sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s, x, y);
  };
  const glow = (x, y, r, c) => {
    let l = g.createRadialGradient(x, y, 0, x, y, r);
    l.addColorStop(0, c);
    l.addColorStop(1, c.slice(0, 7) + '00');
    box(x - r, y - r, 2 * r, 2 * r, l);
  };
  return { canvas, g, box, txt, glow, rng };
}
export function groundMap(maxSize = 6048) {
  const resolution = Math.min(42,Math.floor(maxSize/144));
  const { canvas, g, box, txt, glow, rng } = surface(144*resolution, 90*resolution);
  g.translate(72*resolution, 45*resolution);
  g.scale(resolution, resolution);
  // Every boundary is a pair of parallel straights and two tangent semicircles.
  function stroke(r, w, c, pattern = []) {
    g.beginPath();
    g.moveTo(-HALF, -r);
    g.lineTo(HALF, -r);
    g.arc(HALF, 0, r, -Math.PI / 2, Math.PI / 2);
    g.lineTo(-HALF, r);
    g.arc(-HALF, 0, r, Math.PI / 2, (3 * Math.PI) / 2);
    g.closePath();
    g.setLineDash(pattern);
    g.strokeStyle = c;
    g.lineWidth = w;
    g.stroke();
    g.setLineDash([]);
  }
  const place = (s, r, fn) => {
    const { x, z, normal } = course(s, r);
    g.save();
    g.translate(x, z);
    g.rotate(normal + Math.PI / 2);
    fn();
    g.restore();
  };
  box(-72, -45, 144, 90, '#091427');
  for (let i = -72; i <= 72; i += 2) {
    box(i, -45, 0.024, 90, '#14233e');
    box(-72, i, 144, 0.024, '#14233e');
  }
  stroke(37.4, 11.2, '#122741');
  stroke(33.96, 5.9, '#24344c');
  box(-26, -19.6, 52, 39.2, '#103737');
  stroke(10.6, 19.0, '#123737');
  stroke(19.25, 2.25, '#284259');
  stroke(17, 0.12, '#456e7b');
  stroke(13.8, 1.12, '#224953');
  stroke(11.8, 0.11, '#32606a');
  // Access paths, pit pads and lights in the infield.
  for (const sign of [-1, 1]) {
    g.save();
    g.scale(sign, sign);
    for (let j = 0; j < 11; j++) box(-25 + j * 4.8, -16.8, 2.3, 33.6, '#184346');
    for (let j = 0; j < 3; j++) box(-32, -1 + j * 0.65, 28, 0.16, '#426570');
    box(13, -8, 18, 16, '#28435a');
    box(13.2, -7.8, 17.6, 15.6, '#13253b');
    for (let j = 0; j < 8; j++) {
      box(14 + j * 2, -6.9, 0.08, 13.8, '#708494');
      box(14 + j * 2, -3.3, 2, 0.1, '#516882');
      box(14 + j * 2, 3.3, 2, 0.1, '#516882');
    }
    for (let i = 0; i < 160; i++)
      glow(30 + rng() * 7, rng() * 17 - 8.5, 0.85 + rng(), i % 2 ? '#38765979' : '#21877565');
    for (let x = -26; x <= 26; x += 2) box(x, -34.4, 1.3, 0.24, '#47576a');
    g.restore();
  }
  stroke(26, 11.6, '#0c1729');
  stroke(26, 8.8, '#384556');
  for (let i = 0; i < 1450; i++) {
    const r = 21.68 + rng() * 8.6;
    const len = 4 * HALF + tau * r,
      a = rng() * len,
      t = 0.14 + rng() * 17;
    g.lineDashOffset = -a;
    stroke(r, 0.022 + rng() * 0.071, i % 3 ? '#08132e1f' : '#c3d6f514', [t, len - t]);
  }
  g.lineDashOffset = 0;
  for (let r of [24.4, 24.9, 27.1, 27.6]) {
    stroke(r, 0.42, '#0a16332a');
    const len = 4 * HALF + tau * r;
    for (let i = 0; i < 26; i++) {
      g.lineDashOffset = -rng() * len;
      const v = 1 + rng() * 17;
      stroke(r + rng() * 0.26, 0.04 + rng() * 0.08, '#0b152642', [v, len - v]);
    }
  }
  g.lineDashOffset = 0;
  for (let i = 0; i < 68000; i++)
    box(rng() * 126 - 63, rng() * 76 - 38, 0.048, 0.047, i % 2 ? '#86bbf222' : '#0711273b');
  for (const r of [20.2, 21.54, 30.46, 31.81, 35.85]) {
    const c = r === 20.2 || r === 31.81 ? '#697c98' : '#35daff';
    for (const [w, alpha] of [
      [0.48, '10'],
      [0.24, '27'],
      [0.14, '50'],
      [0.106, 'ff'],
    ])
      stroke(r, w, c + alpha);
  }
  stroke(21.94, 0.08, '#f5ffff');
  stroke(30.06, 0.08, '#f5ffff');
  stroke(26, 0.085, '#c6e6fbcd', [1.28, PERIMETER / 100 - 1.28]);
  for (const r of [21.12, 30.88]) {
    const len = 4 * HALF + tau * r;
    stroke(r, 0.62, '#edf4f8');
    stroke(r, 0.62, '#2f66bd', [len / 152, len / 152]);
    for (let i = 0; i < 2; i++) {
      g.lineDashOffset = -(2 * HALF + (i * len) / 2);
      const t = Math.PI * r;
      stroke(r, 0.62, '#ff5a50', [t, len - t]);
      stroke(
        r,
        0.62,
        '#eaf0fb',
        Array.from({ length: 32 }, (_, i) => (i === 31 ? len - (31 * t) / 32 : t / 32))
      );
    }
    g.lineDashOffset = 0;
  }
  // Curve entry stripes, racing line, distance markers and directional arrows.
  for (let i = 0; i < 2; i++) {
    const end = HALF + (i * PERIMETER) / 2;
    for (let j = 1; j <= 3; j++) {
      place(end - j * 5, 32.86, () => {
        box(-0.95, -0.82, 1.9, 1.64, '#142b4b');
        txt(String(j * 5), 0, 0, 1.13, '#d9f1ff', 'bold');
      });
      place(end - j * 5, 30.9, () => box(-0.12, -0.48, 0.24, 0.96, '#ffde9e'));
    }
    for (let j = 0; j < 4; j++) place(end + j * 1.22, 26, () => box(0, -4.15, 0.14, 8.3, '#ffb48969'));
    for (let j = 0; j < 10; j++) {
      const s = (i * PERIMETER) / 2 + (j * PERIMETER) / 20;
      place(s, 35, () => glow(0, 0, 5, '#7dbbff50'));
      place(s, 20, () => glow(0, 0, 3, '#48ebff37'));
      if (j % 5 === 0) continue;
      place(s, 26, () => {
        for (let k = 0; k < 3; k++) {
          const t = (k - 1) * 0.75;
          g.beginPath();
          g.moveTo(t - 0.38, -1.1);
          g.lineTo(t + 0.23, 0);
          g.lineTo(t - 0.38, 1.1);
          g.lineWidth = 0.23;
          g.strokeStyle = ['#a7daf96b', '#c9ebffa9', '#d5f2ffee'][k];
          g.stroke();
        }
      });
    }
    place((i * PERIMETER) / 2 + 14, 19.38, () => {
      box(-5.9, -0.76, 11.8, 1.52, '#10273e');
      txt('AURORA   //   GP', 0, 0, 1.19, '#c2e1fa');
    });
  }
  for (let i = 0; i < 4; i++) {
    const s = (i * PERIMETER) / 4;
    place(s, 26, () => {
      if (i === 0) {
        for (let j = 0; j < 9; j++) {
          const x = -3.2 - j * 2.57,
            y = j % 2 ? 1.82 : -1.82;
          box(x, y - 1.25, 0.095, 2.5, '#c7e3ffc9');
          for (let k of [-1, 1]) box(x - 1.59, y + 1.25 * k, 1.63, 0.095, '#c7e3ffc9');
        }
        for (let j = 0; j < 18; j++)
          for (let k = 0; k < 3; k++)
            box(k * 0.44 - 0.66, -4.4 + (j * 8.8) / 18, 0.45, 0.49, (j + k) % 2 ? '#0a1124' : '#ffffff');
      } else box(-0.1, -4.4, 0.2, 8.8, '#c9dcff');
    });
    for (const r of [18.72, 33.57]) {
      const p = course(s, r);
      glow(p.x, p.z, 4.2, '#5294ff52');
    }
  }
  glow(0, 0, 13, '#36798267');
  return canvas;
}
// Separate flat signs rotate with the plan camera to keep numbers upright.
export function markerMap(i) {
  const { canvas, g, box, txt } = surface(256, 168);
  box(0, 0, 256, 168, '#112c47');
  box(12, 156, 232, 12, i === 4 ? '#ff785f' : '#79ddf7');
  txt('0' + i, 128, 84, 138, '#f0fcff');
  return canvas;
}
export function islandMap() {
  const { canvas, g, box, txt } = surface(960, 532);
  g.translate(480, 266);
  g.scale(40, 40);
  box(-12, -6.65, 24, 13.3, '#356776');
  box(-11.85, -6.5, 23.7, 13, '#0c2137');
  for (let i = -9; i <= 9; i++) for (let j of [-1, 1]) box(i, j * 5.78, 0.51, 0.12, '#80afb8');
  txt('AURORA', 0, 0.35, 3.72, '#f3fbff');
  txt('C I R C U I T', 0, 3.52, 1.65, '#71f5d2', 'bold');
  g.save();
  g.transform(1, 0, -0.42, 1, 0, 0);
  for (let i = 0; i < 3; i++) box(-3.52 + 1.52 * i, -4.6, 1.07, 2.28, i === 2 ? '#ff785f' : '#65ffda');
  g.restore();
  return canvas;
}
export function horizon() {
  const { g, canvas, rng, box, glow } = surface(4096, 768);
  const sky = g.createLinearGradient(0, 0, 0, 768);
  ['#040c2b', '#102050', '#25427f', '#a479ac', '#ff967e', '#182747'].forEach((c, i) =>
    sky.addColorStop(i / 5, c)
  );
  box(0, 0, 4096, 768, sky);
  for (let i = 0; i < 1750; i++) {
    let d = rng() * 1.7;
    box(rng() * 4096, rng() * 486, d, d, '#e5edff90');
  }
  for (let x = 0; x < 4096; x += 2) {
    const a = (x / 4096) * tau,
      y = 402 + Math.sin(a * 5) * 59 + Math.sin(12 * a) * 21 + Math.sin(3 * a) * 43;
    const c = g.createLinearGradient(0, y - 245, 0, y + 50);
    c.addColorStop(0, '#48f9e000');
    c.addColorStop(0.76, '#38f3ca' + Math.round(80 + 37 * Math.sin(8 * a) + rng() * 32).toString(16));
    c.addColorStop(1, '#40cbff00');
    box(x, y - 245, 2, 295, c);
  }
  glow(2350, 484, 438, '#ffb3ab99');
  glow(2350, 484, 120, '#ffc7bdc9');
  g.fillStyle = '#ffede0';
  g.beginPath();
  g.arc(2350, 484, 37, 0, tau);
  g.fill();
  for (let j = 0; j < 3; j++)
    for (let x = 0; x < 4096; x++) {
      const a = (x / 4096) * tau,
        y =
          592 +
          j * 37 +
          57 * Math.sin(a * (8 + j) + j) +
          23 * Math.cos(a * 27) +
          13 * Math.sin(a * 44) +
          4 * Math.sin(a * 201) +
          rng() * 4;
      box(x, y, 1, 768 - y, ['#705b87', '#374577', '#213258'][j]);
    }
  for (let x = 0; x < 4096; ) {
    const w = 10 + Math.floor(rng() * 29),
      y = 577 + Math.floor(110 * rng());
    box(x, y, w, 768 - y, '#17223e');
    box(x, y, 2, 768 - y, '#494775');
    if (rng() < 0.22) {
      box(x + 3, y - 16, 2, 18, '#222947');
      box(x + 3, y - 16, 2, 3, '#ff6959');
    }
    for (let j = y + 6; j < 725; j += 6)
      for (let k = 4; k < w - 1; k += 5)
        if (rng() < 0.34) box(x + k, j, 2, 3, rng() < 0.4 ? '#ffc587' : '#75b5e6');
    x += w + 2;
  }
  return canvas;
}
export function board(type, n = 1, lit = false) {
  const { canvas, g, box, txt, glow, rng } = surface(1024, 128);
  const mint = lit ? '#79ffcb' : '#aecaff';
  box(0, 0, 1024, 128, '#0a152b');
  if (type === 'stand') {
    for (let j = 0; j < 8; j++)
      for (let x = 0; x < 1024; x += 11) {
        const y = j * 13;
        if (x % 256 > 228 || rng() < 0.23) continue;
        box(
          x,
          y + 1,
          8,
          11,
          ['#5367ad', '#786b99', '#204b7f', '#8693c8', '#ffb474', '#345892', '#ad5879'][
            Math.floor(rng() * 7)
          ]
        );
        box(x + 1, y, 6, 4, '#e8cfc276');
      }
    box(0, 107, 1024, 18, '#142743');
    box(0, 109, 1024, 4, mint);
  } else {
    box(0, 0, 1024, 8, mint);
    box(0, 120, 1024, 8, mint);
    glow(512, 64, 470, lit ? '#1b846777' : '#254eb878');
    txt(
      type === 'gate' ? (n === 4 ? 'FINISH   /   04' : 'GATE   /   0' + n) : 'AURORA    •    CIRCUIT',
      512,
      70,
      type === 'gate' ? 84 : 52,
      '#ffffff'
    );
    for (let j of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const x = 512 + j * (430 - i * 55);
        g.beginPath();
        g.moveTo(x, 28);
        g.lineTo(x - j * 34, 64);
        g.lineTo(x, 100);
        g.lineWidth = 18;
        g.strokeStyle = i === 2 ? '#fe754f' : mint;
        g.stroke();
      }
  }
  return canvas;
}
