import sharp from 'sharp';

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r, g, b) {
  const toHex = (n) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function lerpColor(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  );
}

/**
 * Samples 7 shades across the accent ramp (index 0 = darkest feature, index 6 = brightest highlight).
 * Flips the ramp direction between light and dark themes so a face ALWAYS reads as a positive portrait
 * (dark hair/eyes stay dark, lit skin/highlights stay light).
 */
export function buildPortraitPalette(themeColors, mode) {
  // themeColors.squares = [empty, l1, l2, l3, l4]
  // In light mode: l1 is lightest (#F7C6BF) -> l4 is darkest (#9A0B10)
  // In dark mode:  l1 is darkest (#5A0D12)  -> l4 is brightest (#FF5A5E)
  const [empty, l1, l2, l3, l4] = themeColors.squares;

  if (mode === 'light') {
    // Index 0 (darkest photo pixel) -> deep burgundy (darker than l4)
    // Index 6 (brightest photo pixel) -> soft blush (l1)
    const deepest = lerpColor(l4, '#180203', 0.42);
    const stops = [deepest, l4, l3, l2, l1];
    const shades = [];
    for (let i = 0; i < 7; i++) {
      const pos = (i / 6) * (stops.length - 1);
      const idx = Math.floor(pos);
      const frac = pos - idx;
      shades.push(
        idx >= stops.length - 1
          ? stops[stops.length - 1]
          : lerpColor(stops[idx], stops[idx + 1], frac)
      );
    }
    return { empty, shades };
  }

  // Dark mode: flip the ramp direction relative to light mode so index 0 (darkest photo pixel)
  // stays deep crimson (visibly distinct from empty square) and index 6 (brightest highlight)
  // glows bright coral/red.
  const deepDark = lerpColor(empty, l1, 0.72);
  const brightPeak = lerpColor(l4, '#FFE6E4', 0.42);
  const stops = [deepDark, l1, l2, l3, l4, brightPeak];
  const shades = [];
  for (let i = 0; i < 7; i++) {
    const pos = (i / 6) * (stops.length - 1);
    const idx = Math.floor(pos);
    const frac = pos - idx;
    shades.push(
      idx >= stops.length - 1
        ? stops[stops.length - 1]
        : lerpColor(stops[idx], stops[idx + 1], frac)
    );
  }
  return { empty, shades };
}

function colorDist(a, b) {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Reads the user's photo, crops to the face region, segments out the plain background
 * as shade 0 (empty square), and quantizes the foreground face into 7 shades (1..7,
 * where 1 = darkest feature and 7 = brightest highlight).
 */
export async function buildPortraitGrid(photoPath, crop = {}, gridSize = 40) {
  const image = sharp(photoPath).rotate();
  const meta = await image.metadata();
  const imgW = meta.width ?? 1000;
  const imgH = meta.height ?? 1000;

  const cropSizeFrac = crop.size ?? 0.29;
  const side = Math.min(
    imgW,
    imgH,
    Math.max(64, Math.round(Math.min(imgW, imgH) * cropSizeFrac * (imgH / imgW > 1.2 ? 1.15 : 1)))
  );

  // Interpret x, y as top-left fractional coordinates of the square crop
  const left = Math.max(
    0,
    Math.min(imgW - side, Math.round((crop.x ?? 0.27) * imgW))
  );
  const top = Math.max(
    0,
    Math.min(imgH - side, Math.round((crop.y ?? 0.215) * imgH))
  );

  const { data } = await image
    .extract({ left, top, width: side, height: side })
    .resize(gridSize, gridSize, { kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 0.8 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pixels = [];
  for (let y = 0; y < gridSize; y++) {
    const row = [];
    for (let x = 0; x < gridSize; x++) {
      const idx = (y * gridSize + x) * 3;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      row.push({ r, g, b, lum });
    }
    pixels.push(row);
  }

  // Sample background palette from upper-left and upper-right wall edges separately
  // to handle left-to-right lighting gradients across plain walls.
  const leftSamples = [];
  const rightSamples = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 4; x++) {
      leftSamples.push(pixels[y][x]);
      rightSamples.push(pixels[y][gridSize - 1 - x]);
    }
  }
  const avgColor = (arr) => [
    arr.reduce((s, p) => s + p.r, 0) / arr.length,
    arr.reduce((s, p) => s + p.g, 0) / arr.length,
    arr.reduce((s, p) => s + p.b, 0) / arr.length,
  ];
  const bgLeft = avgColor(leftSamples);
  const bgRight = avgColor(rightSamples);
  const bgRefs = [bgLeft, bgRight];

  // Flood-fill background from top and upper-side borders
  const isBg = Array.from({ length: gridSize }, () =>
    Array(gridSize).fill(false)
  );
  const queue = [];

  const isInProtectedFaceCore = (x, y) => {
    // Protect central face/eyes/smile oval so skin highlights or teeth never flood-fill
    const nx = (x - gridSize * 0.45) / (gridSize * 0.16);
    const ny = (y - gridSize * 0.43) / (gridSize * 0.23);
    if (nx * nx + ny * ny <= 1.0) return true;
    // Protect lower-center collar/shirt/suit area
    if (y >= gridSize * 0.76 && Math.abs(x - gridSize * 0.47) <= gridSize * 0.34) {
      return true;
    }
    return false;
  };

  const looksLikeBackground = (x, y) => {
    if (isInProtectedFaceCore(x, y)) return false;
    const p = pixels[y][x];
    // Warm skin has significantly higher R than G (r - g > 18) and darker/warmer tone than beige wall
    const isLikelySkin = p.r - p.g > 20 && p.r - p.b > 35 && p.lum < 185;
    if (isLikelySkin) return false;

    const minDist = Math.min(
      ...bgRefs.map((ref) => colorDist([p.r, p.g, p.b], ref))
    );
    // Match wall color gradient (bright beige/cream/light gray neutral wall)
    const isNeutralBrightWall =
      p.lum > 142 && Math.abs(p.r - p.g) < 22 && p.r - p.b < 36;
    if (minDist < 62 && p.lum > 125) return true;
    if (isNeutralBrightWall) return true;

    // Gold/ochre wall sign fragments near top/upper-left outside the face core
    const isGoldWallSign =
      p.r > 115 && p.g > 95 && p.b < p.g - 15 && p.r - p.g < 36 && y < gridSize * 0.58;
    if (isGoldWallSign) return true;

    return false;
  };

  // Seed flood fill along top border and upper left/right borders
  for (let x = 0; x < gridSize; x++) {
    if (looksLikeBackground(x, 0)) {
      isBg[0][x] = true;
      queue.push([x, 0]);
    }
  }
  for (let y = 1; y < Math.floor(gridSize * 0.76); y++) {
    if (looksLikeBackground(0, y)) {
      isBg[y][0] = true;
      queue.push([0, y]);
    }
    if (looksLikeBackground(gridSize - 1, y)) {
      isBg[y][gridSize - 1] = true;
      queue.push([gridSize - 1, y]);
    }
  }

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let head = 0;
  while (head < queue.length) {
    const [cx, cy] = queue[head++];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) continue;
      if (isBg[ny][nx]) continue;
      if (looksLikeBackground(nx, ny)) {
        isBg[ny][nx] = true;
        queue.push([nx, ny]);
      }
    }
  }

  // Erase any wall-colored sign pixels in the upper-left corner outside the hair
  for (let y = 0; y < Math.floor(gridSize * 0.36); y++) {
    for (let x = 0; x < Math.floor(gridSize * 0.25); x++) {
      const p = pixels[y][x];
      if (!isBg[y][x] && p.lum > 105 && p.r > 110 && p.g > 85) {
        isBg[y][x] = true;
      }
    }
  }

  // Keep only the primary foreground connected component (head + shoulders),
  // automatically dropping any disconnected wall text/foliage clusters or stray dots.
  const visited = Array.from({ length: gridSize }, () =>
    Array(gridSize).fill(false)
  );
  const components = [];
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      if (isBg[y][x] || visited[y][x]) continue;
      const comp = [];
      const q = [[x, y]];
      visited[y][x] = true;
      let qi = 0;
      while (qi < q.length) {
        const [cx, cy] = q[qi++];
        comp.push([cx, cy]);
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (
            nx < 0 ||
            ny < 0 ||
            nx >= gridSize ||
            ny >= gridSize ||
            isBg[ny][nx] ||
            visited[ny][nx]
          ) {
            continue;
          }
          visited[ny][nx] = true;
          q.push([nx, ny]);
        }
      }
      components.push(comp);
    }
  }
  if (components.length > 1) {
    components.sort((a, b) => b.length - a.length);
    for (let i = 1; i < components.length; i++) {
      for (const [cx, cy] of components[i]) {
        isBg[cy][cx] = true;
      }
    }
  }

  // Collect foreground luminances for percentile contrast stretch
  const fgLums = [];
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      if (!isBg[y][x]) fgLums.push(pixels[y][x].lum);
    }
  }
  fgLums.sort((a, b) => a - b);
  const pLow = fgLums[Math.floor(fgLums.length * 0.05)] ?? 20;
  const pHigh = fgLums[Math.floor(fgLums.length * 0.95)] ?? 210;
  const span = Math.max(1, pHigh - pLow);

  // Build 40x40 shade grid: 0 = empty background, 1..7 = darkest..lightest foreground
  const grid = Array.from({ length: gridSize }, (_, y) =>
    Array.from({ length: gridSize }, (_, x) => {
      if (isBg[y][x]) return 0;
      const norm = Math.max(0, Math.min(1, (pixels[y][x].lum - pLow) / span));
      const curved = Math.pow(norm, 0.88);
      const shade = 1 + Math.min(6, Math.floor(curved * 7));
      return shade;
    })
  );

  return grid;
}
