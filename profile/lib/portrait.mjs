import sharp from 'sharp';

function hexToRgb(hex) {
  const c = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16));
}

function rgbToHex(r, g, b) {
  const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

function lerpColor(a, b, t) {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}

function sampleRamp(stops, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const pos = (i / (n - 1)) * (stops.length - 1);
    const idx = Math.min(stops.length - 2, Math.floor(pos));
    out.push(lerpColor(stops[idx], stops[idx + 1], pos - idx));
  }
  return out;
}

/**
 * 7 portrait shades, index 0 = darkest part of the photo, index 6 = brightest.
 * Light mode: dark photo -> strongest accent (the "full" end of the light ramp).
 * Dark mode: the ramp is flipped, bright photo -> strongest/brightest accent.
 * Either way the face keeps its natural light/dark, so it reads as a face.
 */
export function buildPortraitPalette(theme, mode) {
  const [empty, l1, l2, l3, l4] = theme.squares;
  if (mode === 'light') {
    const deepest = lerpColor(l4, '#1E0B0C', 0.45);
    return { empty, shades: sampleRamp([deepest, l4, l3, l2, l1], 7) };
  }
  // Dark: start at l1 (clearly visible against empty squares), end above l4.
  const peak = lerpColor(l4, '#FFE4E2', 0.55);
  return { empty, shades: sampleRamp([l1, l2, l3, l4, peak], 7) };
}

/**
 * Reads the photo, crops a square around the face, removes the plain background
 * (shade 0 = empty square) and maps the rest into 7 evenly-populated shades (1..7).
 *
 * crop: { centerX, centerY, size } as fractions of the image width/height
 * (size is a fraction of the shorter side).
 */
export async function buildPortraitGrid(photoPath, crop = {}, n = 40) {
  const base = sharp(photoPath).rotate();
  const meta = await base.metadata();
  const W = meta.width;
  const H = meta.height;

  const side = Math.round(Math.min(W, H) * (crop.size ?? 0.3));
  const left = Math.max(0, Math.min(W - side, Math.round((crop.centerX ?? 0.5) * W - side / 2)));
  const top = Math.max(0, Math.min(H - side, Math.round((crop.centerY ?? 0.35) * H - side / 2)));

  const region = sharp(photoPath).rotate().extract({ left, top, width: side, height: side });

  // Colour (for background detection) and contrast-enhanced grey (for shading).
  const S = n * 4; // work at 4x, average down -> less noise
  const color = await region.clone().resize(n, n, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer();
  const grey = await region
    .clone()
    .resize(S, S, { kernel: 'lanczos3' })
    .greyscale()
    .resize(n, n, { kernel: 'lanczos3' })
    .sharpen({ sigma: 0.6, m1: 0.5, m2: 1.5 })
    .raw()
    .toBuffer();

  const px = (x, y) => {
    const i = (y * n + x) * 3;
    const r = color[i];
    const g = color[i + 1];
    const b = color[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    return { r, g, b, lum: 0.299 * r + 0.587 * g + 0.114 * b, sat: max ? (max - min) / max : 0 };
  };

  // Background reference: average of the top rows.
  const refs = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < n; x++) refs.push(px(x, y));
  refs.sort((a, b) => b.lum - a.lum);
  const wall = refs.slice(0, Math.ceil(refs.length * 0.6));
  const wr = wall.reduce((s, p) => s + p.r, 0) / wall.length;
  const wg = wall.reduce((s, p) => s + p.g, 0) / wall.length;
  const wb = wall.reduce((s, p) => s + p.b, 0) / wall.length;

  const isSkin = (p) => p.r > p.g + 12 && p.r > p.b + 30 && p.lum < 200 && p.lum > 45;
  const looksBg = (x, y) => {
    const p = px(x, y);
    // gold lettering: green close to red, blue far below green (skin has g-b small)
    if (p.lum > 95 && p.g - p.b > 42 && p.r - p.g < 45) return true;
    if (isSkin(p) && p.sat > 0.28) return false;
    const d = Math.hypot(p.r - wr, p.g - wg, p.b - wb);
    if (d < 55 && p.lum > 120) return true;
    // gold lettering / bright flowers on the wall
    if (p.lum > 115 && p.b < p.g - 10 && p.r - p.g < 40 && !isSkin(p)) return true;
    if (p.lum > 170 && p.sat < 0.18) return true;
    return false;
  };

  // Flood fill the background from the top edge and the upper sides.
  const bg = Array.from({ length: n }, () => Array(n).fill(false));
  const q = [];
  const seed = (x, y) => {
    if (!bg[y][x] && looksBg(x, y)) {
      bg[y][x] = true;
      q.push([x, y]);
    }
  };
  for (let x = 0; x < n; x++) seed(x, 0);
  for (let y = 0; y < n; y++) {
    seed(0, y);
    seed(n - 1, y);
  }
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let h = 0; h < q.length; h++) {
    const [cx, cy] = q[h];
    for (const [dx, dy] of dirs) {
      const x = cx + dx;
      const y = cy + dy;
      if (x >= 0 && y >= 0 && x < n && y < n) seed(x, y);
    }
  }

  // Torso rows: the white shirt looks like the wall, so fill everything between the
  // outermost body pixels (keeps collar + both shoulders attached to the head).
  for (let y = Math.floor(n * 0.74); y < n; y++) {
    let a = -1;
    let b = -1;
    for (let x = 0; x < n; x++) {
      if (!bg[y][x]) {
        if (a < 0) a = x;
        b = x;
      }
    }
    if (a >= 0 && a < n / 2 && b > n / 2) for (let x = a; x <= b; x++) bg[y][x] = false;
  }

  // Peel off the outline pixels that are mostly wall (hair/wall blend) in the head area.
  for (let pass = 0; pass < 2; pass++) {
    const copy = bg.map((r) => r.slice());
    for (let y = 1; y < Math.floor(n * 0.72); y++) {
      for (let x = 1; x < n - 1; x++) {
        if (copy[y][x]) continue;
        const touchesBg = dirs.some(([dx, dy]) => copy[y + dy][x + dx]);
        const p = px(x, y);
        if (touchesBg && p.lum > 120 && Math.hypot(p.r - wr, p.g - wg, p.b - wb) < 85) bg[y][x] = true;
      }
    }
  }

  // Keep only the biggest foreground blob (head + shoulders).
  const seen = Array.from({ length: n }, () => Array(n).fill(false));
  const blobs = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (bg[y][x] || seen[y][x]) continue;
      const blob = [[x, y]];
      seen[y][x] = true;
      for (let h = 0; h < blob.length; h++) {
        const [cx, cy] = blob[h];
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx >= 0 && ny >= 0 && nx < n && ny < n && !bg[ny][nx] && !seen[ny][nx]) {
            seen[ny][nx] = true;
            blob.push([nx, ny]);
          }
        }
      }
      blobs.push(blob);
    }
  }
  blobs.sort((a, b) => b.length - a.length);
  for (const blob of blobs.slice(1)) for (const [x, y] of blob) bg[y][x] = true;

  // Fill small holes inside the figure (background pockets not connected to the edge).
  // (Flood fill above only marks edge-connected background, so nothing to do here.)

  // Smooth the outline: drop pixels with <=1 foreground neighbours, fill bg with >=3.
  for (let pass = 0; pass < 2; pass++) {
    const copy = bg.map((r) => r.slice());
    for (let y = 1; y < n - 1; y++) {
      for (let x = 1; x < n - 1; x++) {
        const fg = dirs.filter(([dx, dy]) => !copy[y + dy][x + dx]).length;
        if (!copy[y][x] && fg <= 1) bg[y][x] = true;
        else if (copy[y][x] && fg >= 3) bg[y][x] = false;
      }
    }
  }

  // Shade mapping: blend of rank (equalised) and linear position so all 7 shades are used
  // while keeping the natural light/dark relationships of the face.
  const vals = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!bg[y][x]) vals.push(grey[y * n + x]);
  vals.sort((a, b) => a - b);
  const lo = vals[Math.floor(vals.length * 0.02)] ?? 0;
  const hi = vals[Math.floor(vals.length * 0.98)] ?? 255;
  const rank = (v) => {
    let a = 0;
    let b = vals.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (vals[m] < v) a = m + 1;
      else b = m;
    }
    return a / Math.max(1, vals.length - 1);
  };

  return Array.from({ length: n }, (_, y) =>
    Array.from({ length: n }, (_, x) => {
      if (bg[y][x]) return 0;
      const v = grey[y * n + x];
      const lin = Math.max(0, Math.min(1, (v - lo) / Math.max(1, hi - lo)));
      const t = 0.55 * rank(v) + 0.45 * lin;
      return 1 + Math.min(6, Math.floor(t * 7));
    })
  );
}
