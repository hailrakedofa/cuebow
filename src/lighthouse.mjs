// Original illustration for the included silent calibration track.
// Keep static geometry off the animation loop; animate only the waves, gulls and signal.
export function createLighthouse(canvas) {
  const W = canvas.width, H = canvas.height;
  const ctx = canvas.getContext('2d');
  const still = document.createElement('canvas');
  still.width = W;
  still.height = H;
  let g = still.getContext('2d');
  let seed = 1447;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  const gradient = (y0, y1, palette) => {
    const paint = g.createLinearGradient(0, y0, 0, y1);
    palette.forEach(([at, color]) => paint.addColorStop(at, color));
    return paint;
  };
  const box = (x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const shape = (color, ...pts) => {
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.fillStyle = color;
    g.closePath();
    g.fill();
  };
  const circle = (x, y, r, color) => {
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    g.fillStyle = color;
    g.fill();
  };
  const halo = (x, y, r, color) => {
    const beam = g.createRadialGradient(x, y, 0, x, y, r);
    beam.addColorStop(0, color);
    beam.addColorStop(1, 'rgba(255,169,98,0)');
    circle(x, y, r, beam);
  };
  const sky = gradient(0, 453, [[0,'#3a3457'], [.23,'#845776'], [.46,'#da7779'], [.71,'#ff9e71'], [1,'#ffda8b']]);
  box(0, 0, W, 454, sky);
  for (let i = 0; i < 120; i++) circle(W * random(), random() ** 1.5 * 175, random() * 1.5, '#ffecd09e');
  halo(474, 357, 310, '#ffc768cb');
  circle(474, 357, 67, '#fff8c0');

  // Ragged streaks are generated once so the sky stays still when seeking.
  const cloud = (x, y, width, height, depth) => {
    const tone = depth ? '#ffcf9270' : '#62395962';
    const points = [x, y];
    for (let i = 1; i < 52; i++) {
      const k = i / 52;
      const a = Math.sin(k * Math.PI) * (.4 + .6 * Math.cos(9 * k - 2)) + 0.35 * random();
      points.push(x + width * k, y - height * a);
    }
    shape(tone, ...points, x + width, y, x + width * .68, y + height * .1);
    for (let i = 0; i < 11; i++) {
      const x1 = x + random() * width, y1 = y + 2 + random() * height * .4;
      shape(tone, x1 - random() * 96, y1, x1 + random() * 46, y1 - .8, x1, y1 + 2);
    }
  };
  cloud(-75, 160, 620, 57, false);
  cloud(85, 208, 385, 29, false);
  cloud(730, 106, 480, 36, false);
  cloud(525, 294, 484, 27, true);
  cloud(362, 340, 282, 12, true);
  cloud(40, 280, 380, 18, true);
  cloud(853, 334, 610, 30, true);
  cloud(490, 390, 420, 13, true);
  function ridge(color, heights, base, noise) {
    let pts = [];
    for (let i = 2; i < heights.length; i += 2) {
      const [x, y, x1, y1] = heights.slice(i - 2, i + 2);
      for (let j = x; j < x1; j += 4) {
        pts.push(j, y + (j - x) * (y1 - y) / (x1 - x) + (random() - .5) * noise + Math.sin(j / 8) * noise * .24);
      }
    }
    shape(color, ...pts, ...heights.slice(-2), heights.at(-2), base, heights[0], base);
  }
  ridge('#da806f', [0,321,95,300,153,323,229,318,269,344,350,358,404,395,495,418,574,392,653,403,714,375,812,365,910,340,1004,360,1217,304,1440,337], 454, 7);
  ridge('#ae6471', [0,357,85,344,135,356,166,378,192,383,254,413,309,415,433,441,566,446,649,424,710,414,788,385,861,388,1014,360,1181,370,1440,331], 455, 6);
  ridge('#714966', [0,371,34,373,67,384,103,386,134,404,166,416,247,431,279,445,330,454], 456, 7);
  box(0, 452, W, 270, gradient(452, 720, [[0,'#fcab77'], [.14,'#bb6e72'], [.55,'#694964'], [1,'#2e2a49']]));
  for (let i = 0; i < 1220; i++) {
    const p = random() ** 1.85;
    const y = 452 + p * 268, x = W * random();
    const width = (8 + 104 * p) * random() + 8;
    const height = (.45 + p * 3.5) * random();
    shape(i % 5 ? '#3c295723' : '#ffd4a233', x - width, y, x + width * .8, y - height, x + width, y, x, y + height);
  }
  for (let i = 0; i < 335; i++) {
    const k = random() ** 2;
    const x = 476 + (random() - .5) * (102 + 335 * k);
    const y = 452 + 270 * k;
    const w = 9 + random() * (42 + 46 * k);
    g.globalAlpha = (1 - k * .87) * (.32 + random() * .55);
    shape('#ffedaa', x - w * .55, y, x + w * .6, y - 1.7, x + w * .4, y + .8, x - w * .25, y + 1.65);
  }
  g.globalAlpha = 1;
  function tree(x, bottom, height, color) {
    const y = bottom - height;
    box(x - height * .009, y + height * .08, height * .018, height * .92, color);
    for (let j = 0; j < 11; j++) {
      const dy = height * (.05 + j * .075);
      const width = height * (.019 + j * .013);
      shape(color, x, y + dy - height * .065, x + width * (.8 + .4 * random()), y + dy + height * .09,
        x + width * .44, y + dy + height * .079, x + width * .8, y + dy + height * .12,
        x, y + dy + height * .087, x - width * (random() * .3 + .82), y + dy + height * .1);
    }
  }
  for (let i = 0; i < 140; i++) {
    const x = random() * 229;
    tree(x, 408 + x * .29, 25 + random() * 66 * (1 - x / 229), '#403052');
  }
  ridge('#403052', [0,374,48,406,115,417,143,441,212,451,257,479,306,488], 488, 11);
  ridge('#372b4b', [654,498,714,476,746,446,835,435,904,400,1075,420,1250,355,1440,323], 501, 11);
  for (let i = 0; i < 85; i++) {
    const x = 1170 + 270 * random();
    tree(x, 393 - (x - 1170) * .17, 55 + random() * 130, '#3a2c4b');
  }

  // The lantern, gallery and keeper's quarters sit on a headland.
  const ink = '#251e37';
  const X = 1054;
  shape('#e99a6e', 930,381, 963,341, 1008,341, 1037,383, 1037,416, 930,416);
  shape('#874655', 961,347, 997,381, 997,416, 1037,416, 1037,377, 993,347);
  shape(ink, 916,380, 961,333, 1010,333, 1045,378, 992,379, 960,345, 925,382);
  box(968, 318, 11, 22, ink);
  box(952, 376, 14, 26, ink);
  box(941, 380, 7, 12, '#ffe896');
  box(976, 380, 7, 12, '#ffe896');
  const wall = g.createLinearGradient(1008, 0, 1101, 0);
  [[0,'#ffce8f'], [.28,'#ffd69a'], [.38,'#fec182'], [.39,'#ae6a68'], [.75,'#693d53'], [1,'#38233d']].forEach(([at, color]) => wall.addColorStop(at, color));
  shape(wall, X-23,192, X+23,192, X+46,420, X-46,420);
  for (let j = 0; j < 2; j++) {
    const y = 222 + j * 91, w = 26 + 9 * j;
    shape('#d95040', X-w,y, X+w,y, X+w+4,y+37, X-w-4,y+37);
    shape('#7f3043', X-7,y, X+w,y, X+w+4,y+37, X-8,y+37);
    shape('#45253c', X+w - 14,y, X+w,y, X+w+4,y+37, X+w-9,y+37);
  }
  for (const y of [230, 281, 330, 372]) {
    box(X - 16, y, 7, 14, ink);
    box(X - 15, y + 2, 4, 9, '#ffea9b');
  }
  shape(ink, X - 36,189, X + 36,189, X + 24,207, X-24,207);
  box(X - 41, 186, 82, 6, ink);
  box(X - 39, 170, 78, 2, ink);
  for (let i = -3; i <= 3; i++) box(X + i * 12 - 1, 170, 2, 17, ink);
  box(X - 24, 143, 48, 44, ink);
  box(X - 20, 147, 40, 24, '#ffe99d');
  box(X - 23, 143, 4, 37, ink);
  box(X - 10, 145, 2, 30, ink);
  box(X + 10, 145, 2, 30, ink);
  box(X - 32, 141, 64, 5, ink);
  shape(ink, X - 30, 142, X - 23, 132, X - 5, 120, X + 5, 120, X + 23, 132, X + 30, 142);
  box(X - 1.5, 100, 3, 27, ink);
  circle(X, 116, 5, ink);
  halo(X, 158, 65, '#ffae4e91');
  circle(X, 157, 8, '#fffec3');
  for (let i = 0; i < 58; i++) {
    const x = 1100 + 340 * random();
    tree(x, 462 - (x-1100) * .18, 50 + random() * (x - 1100) * .57, ink);
  }
  ridge('#2e223d', [709,555,786,504,820,480,843,459,899,434,933,400,984,407,1023,392,1110,405,1177,385,1320,408,1440,320], 556, 13);
  shape('#63364d', 772,516,848,456, 935,401, 908,452,874,467, 866,481,832,478,845,490);
  shape('#8a4550', 868,458,935,401, 899,436, 910,439);
  shape('#56314a', 905,507, 980,410, 961,474, 969,457, 949,491);
  shape('#49304a', 993,449, 1026,391, 1082,401, 1053,411, 1023,414);
  ridge('#1e1b32', [457,725,532,698,572,672,610,669,633,640,745,598,803,573,887,559,935,540,1084,504,1168,426,1270,431,1367,348,1440,341], H, 16);
  for (let j = 0; j < 24; j++) {
    const x = 1070 + 370 * random();
    tree(x, 565 - (x - 1070) * .35, 38 + random() * (x - 1070) * .45, '#18172f');
  }
  ridge('#18172f', [736,724,904,655,996,588,1097,540,1273,477,1337,394,1422,398,1440,396], H, 25);
  ridge('#1b1a34', [0,540,45,577,142,606,189,610,244,665,380,699,436,723], H, 17);
  for (let j = 0; j < 28; j++) {
    const x = 195 * random();
    tree(x, 580 + x * .55, 30 + 140 * random() * (1 - x / 219), '#1b1a34');
  }

  // Fixed film texture, independent of frame rate and playback direction.
  const pixels = g.getImageData(0, 0, W, H);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grain = (random() - .5) * 14;
    for (let c = i; c < i + 3; c++) pixels.data[c] += grain;
  }
  g.putImageData(pixels, 0, 0);
  g = ctx;
  const waves = Array.from({length: 80}, () => [345 + 270 * random(), 456 + 170 * random(), random() * 36]);
  return ms => {
    const t = ms / 1000;
    g.drawImage(still, 0, 0);
    for (const [x,y,w] of waves) {
      const flicker = (.5 + .5 * Math.sin(y + 3 * t));
      g.globalAlpha = flicker * .62;
      box(x - w * flicker / 2, y, w * flicker, 1.8, '#fff1ad');
    }
    g.globalAlpha = 1;
    for (const [x0, y0, r] of [[298,247,15],[352,253,9],[271,271,10],[598,295,11],[643,280,8],[222,255,7]]) {
      const x = x0 + t * 4.4, y = y0 + 8 * Math.sin(t * .73 + r);
      const wing = r * (.6 + Math.sin(t * 2.5 + r) * .37);
      shape('#492c49', x-r,y-wing, x-r*.26,y-wing*.62, x,y-r*.27, x+r*.58,y-wing*.95, x+r,y-wing, x+r*.57,y-wing*.72, x,y, x-r*.39,y-wing*.57);
    }
    // All nine signal peaks coincide with corrected cue starts: 2.000 ... 28.000 s.
    const dt = t - 2;
    const pulse = dt < 0 || t > 29 ? 0 : Math.exp(-(dt % 3.25) * 3.6);
    const width = 128 + 108 * pulse;
    g.globalAlpha = .18 + .65 * pulse;
    const beam = g.createLinearGradient(148, 158, X, 158);
    beam.addColorStop(0, 'rgba(255,216,142,0)');
    beam.addColorStop(1, '#ffed96');
    shape(beam, X,153, X,164, 148,222+width, 148,222-width);
    halo(X, 158, 108, '#fffba1');
    g.globalAlpha = 1;
    circle(X, 158, 5 + 13 * pulse, '#ffffd4');
  };
}
