import { createHash } from 'node:crypto';
import { buildEmbeddedFontCss } from './font.mjs';
import { renderIconMarkup } from './icons.mjs';
import { buildPixelTextGrid } from './pixel-font.mjs';
import { buildPortraitPalette } from './portrait.mjs';

export function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function shortHash(seedText) {
  return createHash('sha256').update(String(seedText)).digest('hex').slice(0, 7);
}

function seededRand(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapText(text, maxChars = 60, maxLines = 2) {
  const words = String(text ?? '').trim().split(/\s+/);
  const lines = [];
  let current = '';
  let truncated = false;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
    } else if (lines.length < maxLines - 1) {
      if (current) lines.push(current);
      current = word;
    } else {
      truncated = true;
      break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (truncated && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] =
      last.length > maxChars - 1
        ? `${last.slice(0, maxChars - 1).trimEnd()}…`
        : `${last}…`;
  }
  return lines;
}

function formatNumber(n) {
  return Number(n ?? 0).toLocaleString('en-US');
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatShortDate(iso, includeYear = false) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  const mon = MONTHS[(m ?? 1) - 1] ?? '';
  return includeYear ? `${mon} ${d}, ${y}` : `${mon} ${d}`;
}

function sampleBadgeMarkup(x, y, theme, textTracker) {
  const label = 'Sample data';
  textTracker.regular += label;
  const badgeW = 94;
  return `
    <g transform="translate(${x - badgeW}, ${y})">
      <rect width="${badgeW}" height="22" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1" />
      <rect x="8" y="8" width="6" height="6" rx="1.5" fill="${theme.squares[3]}" />
      <text x="19" y="14.5" font-size="10.5" font-weight="400" fill="${theme.secondaryText}">${label}</text>
    </g>
  `;
}

function cardFrame(width, height, theme) {
  return `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="16" fill="${theme.card}" stroke="${theme.border}" stroke-width="1" />`;
}

async function finalizeSvg({ width, height, title, css, body, textTracker }) {
  const fontCss = await buildEmbeddedFontCss({
    regularText: textTracker.regular,
    boldText: textTracker.bold,
  });

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}">`,
    `<title>${escapeXml(title)}</title>`,
    `<style>`,
    fontCss,
    `svg { font-family: 'JetBrains Mono', monospace; }`,
    css,
    `@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }`,
    `</style>`,
    body,
    `</svg>`,
    '',
  ].join('\n');
}

// ============================================================================
// 1. HEADER CARD (1280 x 420)
// ============================================================================
export async function renderHeaderCard(config, portraitGrid, mode) {
  const width = 1280;
  const height = 420;
  const theme = config.theme[mode];
  const textTracker = { regular: '', bold: '' };

  const palette = buildPortraitPalette(theme, mode);

  // Left: 40x40 rounded-square face portrait
  const gridSize = portraitGrid.length;
  const pCell = 7;
  const pGap = 2;
  const pPitch = pCell + pGap; // 9px -> 40*9 - 2 = 358px
  const pStartX = 36;
  const pStartY = 31;

  const portraitRects = [];
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      const shade = portraitGrid[y][x];
      const fill = shade === 0 ? palette.empty : palette.shades[shade - 1];
      const bucket = Math.min(19, Math.floor(((x + y) / (gridSize * 2 - 2)) * 20));
      const rx = pStartX + x * pPitch;
      const ry = pStartY + y * pPitch;
      const cls = shade === 0 ? `pe p${bucket}` : `pf p${bucket}`;
      portraitRects.push(
        `<rect class="${cls}" x="${rx}" y="${ry}" width="${pCell}" height="${pCell}" rx="1.6" fill="${fill}" />`
      );
    }
  }

  // Right: Name in 5x7 pixel font on a contribution-style square grid
  const headerName = config.header.name || 'Developer';
  const { grid: nameGrid, rows: nRows, cols: nCols } = buildPixelTextGrid(
    headerName,
    { padX: 2, padY: 2, letterGap: 1 }
  );

  const rightX = 434;
  const maxGridW = width - rightX - 40; // 806px
  const nPitch = Math.max(8, Math.min(12, Math.floor((maxGridW + 2) / nCols)));
  const nGap = 2;
  const nSize = nPitch - nGap;
  const nStartX = rightX;
  const nStartY = 86;

  const rand = seededRand(4201337);
  const nameActive = mode === 'light' ? theme.squares[3] : theme.squares[4];
  const nameShimmer = mode === 'light' ? '#FF9088' : '#FFD4D6';

  const nameRects = [];
  for (let r = 0; r < nRows; r++) {
    for (let c = 0; c < nCols; c++) {
      const isLetter = nameGrid[r][c];
      // Seeded random initial contribution graph state (levels 0..3)
      const rv = rand();
      const rndLvl = rv < 0.42 ? 0 : rv < 0.72 ? 1 : rv < 0.90 ? 2 : 3;
      const rndFill = theme.squares[rndLvl];
      const rx = nStartX + c * nPitch;
      const ry = nStartY + r * nPitch;
      const fill = isLetter ? nameActive : theme.squares[0];
      const cls = isLetter ? `nm c${c}` : `bg c${c}`;
      nameRects.push(
        `<rect class="${cls}" style="--r:${rndFill}" x="${rx}" y="${ry}" width="${nSize}" height="${nSize}" rx="2.2" fill="${fill}" />`
      );
    }
  }

  const eyebrow = `@${config.github.username}  ·  ${config.github.displayName}`;
  const role = config.header.role;
  const location = config.header.location;
  const legendLess = 'Less';
  const legendMore = 'More';

  textTracker.regular += `${eyebrow}${location}${legendLess}${legendMore}`;
  textTracker.bold += role;

  const metaY = nStartY + nRows * nPitch + 44;

  // CSS wave delays for portrait (20 diagonal buckets) and name grid columns
  const portraitDelayCss = Array.from(
    { length: 20 },
    (_, i) => `.p${i}{animation-delay:${(i * 0.065).toFixed(3)}s;}`
  ).join('');

  const colStep = Math.min(0.026, 1.55 / Math.max(1, nCols));
  const colDelayCss = Array.from(
    { length: nCols },
    (_, c) => `.c${c}{animation-delay:${(c * colStep).toFixed(3)}s;}`
  ).join('');

  const css = `
    .pf { transform-box: fill-box; transform-origin: center; animation: p-pop 13s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    .pe { transform-box: fill-box; transform-origin: center; animation: p-empty 13s ease-in-out infinite backwards; }
    .bg { animation: g-bg 13s ease-in-out infinite backwards; }
    .nm { transform-box: fill-box; transform-origin: center; animation: g-name 13s ease-in-out infinite backwards; }
    .hdr-meta { animation: m-in 13s cubic-bezier(0.22,1,0.36,1) infinite backwards; animation-delay: 0.9s; }
    .hdr-sub { animation: m-in 13s cubic-bezier(0.22,1,0.36,1) infinite backwards; animation-delay: 1.15s; }
    ${portraitDelayCss}
    ${colDelayCss}
    @keyframes p-pop {
      0%, 2% { opacity: 0; transform: scale(0.2); }
      8% { opacity: 1; transform: scale(1.08); }
      11%, 87% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.25); }
    }
    @keyframes p-empty {
      0%, 2% { opacity: 0.15; }
      9%, 87% { opacity: 1; }
      94%, 100% { opacity: 0.15; }
    }
    @keyframes g-bg {
      0%, 9% { fill: var(--r); }
      14%, 87% { fill: ${theme.squares[0]}; }
      93%, 100% { fill: var(--r); }
    }
    @keyframes g-name {
      0%, 8% { fill: var(--r); transform: scale(1); }
      12% { fill: ${nameShimmer}; transform: scale(1.12); }
      16%, 41% { fill: ${nameActive}; transform: scale(1); }
      45% { fill: ${nameShimmer}; transform: scale(1.07); }
      50%, 69% { fill: ${nameActive}; transform: scale(1); }
      73% { fill: ${nameShimmer}; transform: scale(1.07); }
      78%, 87% { fill: ${nameActive}; transform: scale(1); }
      93%, 100% { fill: var(--r); transform: scale(1); }
    }
    @keyframes m-in {
      0%, 4% { opacity: 0; transform: translateY(8px); }
      12%, 87% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(4px); }
    }
  `;

  // Tiny pixel location pin built of 5 small squares
  const pinX = rightX;
  const pinY = metaY + 26;
  const pixelPin = `
    <g fill="${theme.squares[3]}">
      <rect x="${pinX + 3}" y="${pinY}" width="6" height="3" rx="0.8" />
      <rect x="${pinX}" y="${pinY + 3}" width="3" height="6" rx="0.8" />
      <rect x="${pinX + 9}" y="${pinY + 3}" width="3" height="6" rx="0.8" />
      <rect x="${pinX + 3}" y="${pinY + 9}" width="6" height="3" rx="0.8" />
      <rect x="${pinX + 4.5}" y="${pinY + 12}" width="3" height="3" rx="0.8" />
    </g>
  `;

  // Bottom-right contribution legend
  const legY = 372;
  const legStartX = 1094;
  const legendSquares = theme.squares
    .map(
      (c, i) =>
        `<rect x="${legStartX + 38 + i * 15}" y="${legY - 9}" width="11" height="11" rx="2.4" fill="${c}" />`
    )
    .join('');

  const body = `
    ${cardFrame(width, height, theme)}
    <g>${portraitRects.join('')}</g>

    <g>
      <rect x="${rightX}" y="53" width="10" height="10" rx="2.5" fill="${theme.squares[3]}" />
      <text x="${rightX + 18}" y="62.5" font-size="13" font-weight="400" fill="${theme.secondaryText}">${escapeXml(eyebrow)}</text>
    </g>

    <g>${nameRects.join('')}</g>

    <g class="hdr-meta">
      <rect x="${rightX}" y="${metaY - 17}" width="14" height="14" rx="3.2" fill="${theme.squares[3]}" />
      <text x="${rightX + 24}" y="${metaY - 2}" font-size="25" font-weight="700" fill="${theme.text}">${escapeXml(role)}</text>
    </g>

    <g class="hdr-sub">
      ${pixelPin}
      <text x="${rightX + 22}" y="${metaY + 39}" font-size="16" font-weight="400" fill="${theme.secondaryText}">${escapeXml(location)}</text>
    </g>

    <line x1="${rightX}" y1="348" x2="${width - 40}" y2="348" stroke="${theme.border}" stroke-width="1" />
    <g>
      <text x="${legStartX}" y="${legY}" font-size="11.5" font-weight="400" fill="${theme.secondaryText}">${legendLess}</text>
      ${legendSquares}
      <text x="${legStartX + 118}" y="${legY}" font-size="11.5" font-weight="400" fill="${theme.secondaryText}">${legendMore}</text>
    </g>
  `;

  return finalizeSvg({
    width,
    height,
    title: `${config.header.name} — ${config.header.role} from ${config.header.location}`,
    css,
    body,
    textTracker,
  });
}

// ============================================================================
// 2. ABOUT CARD — git log --graph (1280 x dynamic)
// ============================================================================
export async function renderAboutCard(config, mode) {
  const width = 1280;
  const theme = config.theme[mode];
  const commits = config.about.commits ?? [];
  const rowH = 44;
  const topPad = 88;
  const height = Math.max(240, topPad + commits.length * rowH + 24);
  const textTracker = { regular: '', bold: '' };

  const headerCmd = `$ ${config.about.title || 'git log --graph --oneline --decorate'}`;
  const headTag = '(HEAD -> main)';
  const branchBadge = 'main';
  textTracker.regular += headerCmd;
  textTracker.bold += `${headTag}${branchBadge}`;

  const lineX = 56;
  const lineStartY = topPad + 6;
  const lineEndY =
    commits.length > 1 ? topPad + (commits.length - 1) * rowH + 6 : lineStartY + 1;
  const lineLen = Math.max(1, lineEndY - lineStartY);

  const commitRows = commits
    .map((c, i) => {
      const hash = shortHash(`${c.date}:${c.message}`);
      const y = topPad + i * rowH;
      const isHead = i === 0;
      const nodeColor =
        i === 0
          ? theme.squares[4]
          : i === 1
            ? theme.squares[3]
            : i === 2
              ? theme.squares[2]
              : theme.squares[2];

      textTracker.bold += hash;
      textTracker.regular += `${c.message}${c.date}`;

      const headMarkup = isHead
        ? `<text x="166" y="${y + 11}" font-size="13.5" font-weight="700" fill="${theme.squares[3]}">${escapeXml(headTag)}</text>`
        : '';
      const msgX = isHead ? 286 : 166;
      const maxMsgChars = isHead ? 72 : 84;
      const msg =
        c.message.length > maxMsgChars
          ? `${c.message.slice(0, maxMsgChars - 1)}…`
          : c.message;
      if (msg.endsWith('…')) textTracker.regular += '…';

      return `
        <g class="c-row r${i}">
          ${
            isHead
              ? `<rect x="${lineX - 9}" y="${y - 3}" width="18" height="18" rx="4.5" fill="none" stroke="${theme.squares[3]}" stroke-width="1.5" opacity="0.55" />`
              : ''
          }
          <rect class="c-node n${i}" x="${lineX - 6}" y="${y}" width="12" height="12" rx="3" fill="${nodeColor}" />
          <text x="92" y="${y + 11}" font-size="14" font-weight="700" fill="${theme.squares[mode === 'light' ? 4 : 4]}">${hash}</text>
          ${headMarkup}
          <text x="${msgX}" y="${y + 11}" font-size="14.5" font-weight="400" fill="${theme.text}">${escapeXml(msg)}</text>
          <text x="${width - 42}" y="${y + 11}" font-size="13" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(c.date)}</text>
        </g>
      `;
    })
    .join('');

  const rowDelays = commits
    .map(
      (_, i) =>
        `.r${i}{animation-delay:${(0.18 + i * 0.28).toFixed(2)}s;}.n${i}{animation-delay:${(0.18 + i * 0.28).toFixed(2)}s;}`
    )
    .join('');

  const css = `
    .g-line { stroke-dasharray: ${lineLen}; stroke-dashoffset: 0; animation: draw-line 12s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    .c-row { animation: row-in 12s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    .c-node { transform-box: fill-box; transform-origin: center; animation: node-pop 12s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    ${rowDelays}
    @keyframes draw-line {
      0%, 2% { stroke-dashoffset: ${lineLen}; opacity: 0.4; }
      20%, 88% { stroke-dashoffset: 0; opacity: 1; }
      95%, 100% { stroke-dashoffset: ${lineLen}; opacity: 0.2; }
    }
    @keyframes row-in {
      0%, 1% { opacity: 0; transform: translateY(-6px); }
      7%, 87% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(4px); }
    }
    @keyframes node-pop {
      0%, 1% { transform: scale(0.2); }
      6% { transform: scale(1.18); }
      9%, 87% { transform: scale(1); }
      94%, 100% { transform: scale(0.2); }
    }
  `;

  const body = `
    ${cardFrame(width, height, theme)}
    <g>
      <rect x="34" y="28" width="10" height="10" rx="2.5" fill="${theme.squares[3]}" />
      <rect x="49" y="28" width="10" height="10" rx="2.5" fill="${theme.squares[2]}" />
      <rect x="64" y="28" width="10" height="10" rx="2.5" fill="${theme.squares[1]}" />
      <text x="92" y="37.5" font-size="13.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(headerCmd)}</text>
      <rect x="${width - 102}" y="22" width="60" height="22" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1" />
      <text x="${width - 72}" y="36.5" font-size="11.5" font-weight="700" text-anchor="middle" fill="${theme.squares[3]}">${branchBadge}</text>
    </g>
    <line x1="24" y1="60" x2="${width - 24}" y2="60" stroke="${theme.border}" stroke-width="1" />

    <line class="g-line" x1="${lineX}" y1="${lineStartY}" x2="${lineX}" y2="${lineEndY}" stroke="${theme.squares[2]}" stroke-width="3" stroke-linecap="square" />
    ${commitRows}
  `;

  return finalizeSvg({
    width,
    height,
    title: `About ${config.header.name} — git log`,
    css,
    body,
    textTracker,
  });
}

// ============================================================================
// 3. STACK CARD — 8 square tiles per row, flipping in one by one (1280 x dynamic)
// ============================================================================
export async function renderStackCard(config, mode) {
  const width = 1280;
  const theme = config.theme[mode];
  const cols = config.stack.columns || 8;
  const items = config.stack.items ?? [];
  const rows = Math.max(1, Math.ceil(items.length / cols));

  const padX = 48;
  const gap = 16;
  const tileSize = Math.floor((width - padX * 2 - gap * (cols - 1)) / cols); // 134px square
  const gridWidth = cols * tileSize + (cols - 1) * gap;
  const startX = Math.round((width - gridWidth) / 2);
  const startY = 66;
  const height = startY + rows * tileSize + (rows - 1) * gap + 32;

  const textTracker = { regular: '', bold: '' };
  const title = (config.stack.title || 'Tech Stack').toUpperCase();
  const countText = `${items.length} tools · ${cols} per row`;
  textTracker.bold += title;
  textTracker.regular += countText;

  const tilesMarkup = items
    .map((item, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const x = startX + c * (tileSize + gap);
      const y = startY + r * (tileSize + gap);

      const label = item.name ?? '';
      textTracker.regular += label;

      const iconSize = 38;
      const iconX = x + (tileSize - iconSize) / 2;
      const iconY = y + 30;
      const dotColor = theme.squares[2 + (idx % 3)];
      const iconMarkup = renderIconMarkup(item.icon, theme.text, {
        x: iconX,
        y: iconY,
        size: iconSize,
      });

      return `
        <g class="s-tile t${idx}">
          <rect x="${x}" y="${y}" width="${tileSize}" height="${tileSize}" rx="12" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1" />
          <rect x="${x + tileSize - 16}" y="${y + 10}" width="6" height="6" rx="1.5" fill="${dotColor}" />
          ${iconMarkup}
          <text x="${x + tileSize / 2}" y="${y + tileSize - 22}" font-size="12.5" font-weight="400" text-anchor="middle" fill="${theme.text}">${escapeXml(label)}</text>
        </g>
      `;
    })
    .join('');

  const tileStep = Math.min(0.11, 2.0 / Math.max(1, items.length));
  const tileDelayCss = items
    .map((_, idx) => `.t${idx}{animation-delay:${(idx * tileStep).toFixed(3)}s;}`)
    .join('');

  const css = `
    .s-tile { transform-box: fill-box; transform-origin: center; animation: tile-flip 11.5s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    ${tileDelayCss}
    @keyframes tile-flip {
      0%, 1% { opacity: 0; transform: scaleX(0); }
      7% { opacity: 1; transform: scaleX(1.04); }
      10%, 88% { opacity: 1; transform: scaleX(1); }
      94%, 100% { opacity: 0; transform: scaleX(0); }
    }
  `;

  const body = `
    ${cardFrame(width, height, theme)}
    <g>
      <rect x="${startX}" y="27" width="12" height="12" rx="3" fill="${theme.squares[3]}" />
      <text x="${startX + 20}" y="38" font-size="14.5" font-weight="700" fill="${theme.text}">${escapeXml(title)}</text>
      <text x="${width - startX}" y="38" font-size="12" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(countText)}</text>
    </g>
    ${tilesMarkup}
  `;

  return finalizeSvg({
    width,
    height,
    title: `${config.header.name} — Tech Stack`,
    css,
    body,
    textTracker,
  });
}

// ============================================================================
// 4. STATS CARD — half width (630 x 360), log-scale stacked block towers
// ============================================================================
export async function renderStatsCard(config, data, mode) {
  const width = 630;
  const height = 360;
  const theme = config.theme[mode];
  const textTracker = { regular: '', bold: '' };

  const heading = 'GITHUB STATS';
  const scaleNote = 'log scale';
  textTracker.bold += heading;
  textTracker.regular += scaleNote;

  const metrics = [
    { label: 'Commits', value: data.stats.commits ?? 0 },
    { label: 'PRs', value: data.stats.prs ?? 0 },
    { label: 'Issues', value: data.stats.issues ?? 0 },
    { label: 'Stars', value: data.stats.stars ?? 0 },
    { label: 'Repos', value: data.stats.repos ?? 0 },
  ];

  const maxBlocks = 11;
  const maxRef = Math.max(100, ...metrics.map((m) => m.value));
  const logMax = Math.log10(maxRef + 1);

  const sq = 14;
  const sqGap = 3;
  const pitchY = sq + sqGap; // 17px
  const baselineY = 296;
  const colSpacing = 108;
  const firstCenterX = 99;

  const towers = [];
  const delayRules = [];

  metrics.forEach((m, colIdx) => {
    const cx = firstCenterX + colIdx * colSpacing;
    const blocks =
      m.value <= 0
        ? 0
        : Math.max(
            1,
            Math.min(
              maxBlocks,
              Math.round((Math.log10(m.value + 1) / logMax) * maxBlocks)
            )
          );

    const valStr = formatNumber(m.value);
    textTracker.bold += valStr;
    textTracker.regular += m.label;

    // Subtle empty-square ghost slots up to maxBlocks so the grid rhythm is always visible
    const ghosts = [];
    for (let t = 0; t < maxBlocks; t++) {
      const y = baselineY - (t + 1) * pitchY;
      ghosts.push(
        `<rect x="${cx - sq - sqGap / 2}" y="${y}" width="${sq}" height="${sq}" rx="2.8" fill="${theme.squares[0]}" opacity="0.45" />`,
        `<rect x="${cx + sqGap / 2}" y="${y}" width="${sq}" height="${sq}" rx="2.8" fill="${theme.squares[0]}" opacity="0.45" />`
      );
    }

    const activeBlocks = [];
    for (let t = 0; t < blocks; t++) {
      const y = baselineY - (t + 1) * pitchY;
      const frac = blocks <= 1 ? 1 : t / (blocks - 1);
      const shadeIdx = frac < 0.25 ? 1 : frac < 0.55 ? 2 : frac < 0.85 ? 3 : 4;
      const fill = theme.squares[shadeIdx];
      const cls = `b-${colIdx}-${t}`;
      const delay = (colIdx * 0.22 + t * 0.055).toFixed(3);
      delayRules.push(`.${cls}{animation-delay:${delay}s;}`);

      activeBlocks.push(
        `<rect class="blk ${cls}" x="${cx - sq - sqGap / 2}" y="${y}" width="${sq}" height="${sq}" rx="2.8" fill="${fill}" />`,
        `<rect class="blk ${cls}" x="${cx + sqGap / 2}" y="${y}" width="${sq}" height="${sq}" rx="2.8" fill="${fill}" />`
      );
    }

    const numY = baselineY - blocks * pitchY - 12;
    const numCls = `v-${colIdx}`;
    const numDelay = (colIdx * 0.22 + blocks * 0.055 + 0.1).toFixed(3);
    delayRules.push(`.${numCls}{animation-delay:${numDelay}s;}`);

    towers.push(`
      <g>
        ${ghosts.join('')}
        ${activeBlocks.join('')}
        <text class="val ${numCls}" x="${cx}" y="${numY}" font-size="14.5" font-weight="700" text-anchor="middle" fill="${theme.text}">${escapeXml(valStr)}</text>
        <text x="${cx}" y="${baselineY + 24}" font-size="12.5" font-weight="400" text-anchor="middle" fill="${theme.secondaryText}">${escapeXml(m.label)}</text>
      </g>
    `);
  });

  const css = `
    .blk { animation: blk-drop 11s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    .val { animation: val-pop 11s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    ${delayRules.join('')}
    @keyframes blk-drop {
      0%, 1% { opacity: 0; transform: translateY(-28px); }
      7% { opacity: 1; transform: translateY(1.5px); }
      9%, 88% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(10px); }
    }
    @keyframes val-pop {
      0%, 1% { opacity: 0; transform: translateY(-8px); }
      8%, 88% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(4px); }
    }
  `;

  const body = `
    ${cardFrame(width, height, theme)}
    <g>
      <rect x="30" y="27" width="12" height="12" rx="3" fill="${theme.squares[3]}" />
      <text x="50" y="38" font-size="14.5" font-weight="700" fill="${theme.text}">${heading}</text>
      ${
        data.isSample
          ? sampleBadgeMarkup(width - 28, 22, theme, textTracker)
          : `<text x="${width - 30}" y="38" font-size="11.5" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${scaleNote}</text>`
      }
    </g>
    <line x1="36" y1="${baselineY + 4}" x2="${width - 36}" y2="${baselineY + 4}" stroke="${theme.border}" stroke-width="1" />
    ${towers.join('')}
    ${
      data.isSample
        ? `<text x="${width - 30}" y="${height - 14}" font-size="10.5" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${scaleNote}</text>`
        : ''
    }
  `;

  return finalizeSvg({
    width,
    height,
    title: `${config.header.name} — GitHub Stats`,
    css,
    body,
    textTracker,
  });
}

// ============================================================================
// 5. LANGUAGES CARD — half width (630 x 360), 10x10 grid (1 square = 1%) + legend
// ============================================================================
function allocate100Squares(languages) {
  const valid = (languages ?? []).filter((l) => (l.size ?? l.percent ?? 0) > 0);
  if (valid.length === 0) {
    return [{ name: 'Code', squares: 100 }];
  }

  const top = valid.slice(0, 5).map((l) => ({
    name: l.name,
    weight: l.size ?? l.percent ?? 0,
  }));
  const restWeight = valid
    .slice(5)
    .reduce((sum, l) => sum + (l.size ?? l.percent ?? 0), 0);
  if (restWeight > 0) {
    top.push({ name: 'Other', weight: restWeight });
  }

  const totalWeight = top.reduce((s, l) => s + l.weight, 0) || 1;
  const exact = top.map((l) => ({
    name: l.name,
    raw: (l.weight / totalWeight) * 100,
    floor: Math.floor((l.weight / totalWeight) * 100),
  }));

  let assigned = exact.reduce((s, l) => s + l.floor, 0);
  const byRemainder = exact
    .map((l, idx) => ({ idx, rem: l.raw - l.floor }))
    .sort((a, b) => b.rem - a.rem);

  let ptr = 0;
  while (assigned < 100) {
    exact[byRemainder[ptr % byRemainder.length].idx].floor += 1;
    assigned += 1;
    ptr += 1;
  }

  return exact
    .filter((l) => l.floor > 0)
    .map((l) => ({ name: l.name, squares: l.floor }));
}

export async function renderLanguagesCard(config, data, mode) {
  const width = 630;
  const height = 360;
  const theme = config.theme[mode];
  const textTracker = { regular: '', bold: '' };

  const heading = 'LANGUAGES';
  const caption = '1 square = 1%';
  textTracker.bold += heading;
  textTracker.regular += caption;

  const langPalette =
    mode === 'light'
      ? ['#E1141A', '#9A0B10', '#F08A80', '#C9623B', '#7A5E5A', '#DFC1B9']
      : ['#FF5A5E', '#E1141A', '#F08A80', '#D97B59', '#A98F8B', '#583A3B'];

  const buckets = allocate100Squares(data.languages).map((b, i) => ({
    ...b,
    color: langPalette[i % langPalette.length],
  }));

  // Map 100 squares in row-major order
  const squareColors = [];
  for (const b of buckets) {
    for (let k = 0; k < b.squares; k++) {
      squareColors.push(b.color);
    }
  }

  const gridX = 34;
  const gridY = 72;
  const cell = 21;
  const gap = 4;
  const pitch = cell + gap; // 25px -> 246x246

  const baseCells = [];
  const activeCells = [];
  const cellDelays = [];

  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gridX + c * pitch;
    const y = gridY + r * pitch;
    baseCells.push(
      `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="4" fill="${theme.squares[0]}" />`
    );
    activeCells.push(
      `<rect class="l-sq ls${i}" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="4" fill="${squareColors[i]}" />`
    );
    cellDelays.push(`.ls${i}{animation-delay:${(i * 0.022).toFixed(3)}s;}`);
  }

  // Right-side legend
  const legX = 314;
  const legStartY = 88;
  const legRowH = 38;
  const legendRows = buckets
    .map((b, idx) => {
      const y = legStartY + idx * legRowH;
      const pct = `${b.squares}%`;
      textTracker.regular += b.name;
      textTracker.bold += pct;

      return `
        <g class="l-leg lg${idx}">
          <rect x="${legX}" y="${y}" width="14" height="14" rx="3.2" fill="${b.color}" />
          <text x="${legX + 24}" y="${y + 11.5}" font-size="14" font-weight="400" fill="${theme.text}">${escapeXml(b.name)}</text>
          <text x="${width - 34}" y="${y + 11.5}" font-size="14" font-weight="700" text-anchor="end" fill="${theme.text}">${pct}</text>
          <line x1="${legX}" y1="${y + 24}" x2="${width - 34}" y2="${y + 24}" stroke="${theme.border}" stroke-width="1" opacity="0.65" />
        </g>
      `;
    })
    .join('');

  const legDelays = buckets
    .map((_, i) => `.lg${i}{animation-delay:${(0.35 + i * 0.22).toFixed(2)}s;}`)
    .join('');

  const css = `
    .l-sq { transform-box: fill-box; transform-origin: center; animation: l-pop 12.5s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    .l-leg { animation: lg-in 12.5s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    ${cellDelays.join('')}
    ${legDelays}
    @keyframes l-pop {
      0%, 1% { opacity: 0; transform: scale(0.2); }
      5% { opacity: 1; transform: scale(1.1); }
      7%, 87% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.25); }
    }
    @keyframes lg-in {
      0%, 2% { opacity: 0; transform: translateX(8px); }
      9%, 87% { opacity: 1; transform: translateX(0); }
      94%, 100% { opacity: 0; transform: translateX(4px); }
    }
  `;

  const body = `
    ${cardFrame(width, height, theme)}
    <g>
      <rect x="30" y="27" width="12" height="12" rx="3" fill="${theme.squares[3]}" />
      <text x="50" y="38" font-size="14.5" font-weight="700" fill="${theme.text}">${heading}</text>
      ${data.isSample ? sampleBadgeMarkup(width - 28, 22, theme, textTracker) : ''}
    </g>
    <g>${baseCells.join('')}</g>
    <g>${activeCells.join('')}</g>
    <g>${legendRows}</g>
    <text x="${width - 34}" y="${height - 18}" font-size="11" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${caption}</text>
  `;

  return finalizeSvg({
    width,
    height,
    title: `${config.header.name} — Top Languages`,
    css,
    body,
    textTracker,
  });
}

// ============================================================================
// 6. STREAK CARD — Full-year graph + longest streak wave + 3 stat blocks (1280 x 300)
// ============================================================================
function analyzeCalendar(calendar) {
  const weeks = calendar?.weeks ?? [];
  const days = [];
  for (const w of weeks) {
    for (const d of w.contributionDays ?? []) {
      days.push(d);
    }
  }

  let longestLen = 0;
  let longestStart = null;
  let longestEnd = null;
  let longestDates = [];

  let runLen = 0;
  let runStart = null;
  let runDates = [];

  for (const d of days) {
    if (d.count > 0) {
      if (runLen === 0) runStart = d.date;
      runLen += 1;
      runDates.push(d.date);
      if (runLen >= longestLen) {
        longestLen = runLen;
        longestStart = runStart;
        longestEnd = d.date;
        longestDates = [...runDates];
      }
    } else {
      runLen = 0;
      runStart = null;
      runDates = [];
    }
  }

  // Current streak: count backwards from latest day (allowing today to be 0 if yesterday was active)
  let curLen = 0;
  let curStart = null;
  let curEnd = null;
  if (days.length > 0) {
    let idx = days.length - 1;
    if (days[idx].count === 0 && idx > 0 && days[idx - 1].count > 0) {
      idx -= 1;
    }
    if (days[idx].count > 0) {
      curEnd = days[idx].date;
      while (idx >= 0 && days[idx].count > 0) {
        curStart = days[idx].date;
        curLen += 1;
        idx -= 1;
      }
    }
  }

  const firstDate = days[0]?.date ?? null;
  const lastDate = days[days.length - 1]?.date ?? null;
  const total =
    calendar?.totalContributions ??
    days.reduce((sum, d) => sum + (d.count ?? 0), 0);

  return {
    weeks,
    total,
    firstDate,
    lastDate,
    longest: {
      length: longestLen,
      startDate: longestStart,
      endDate: longestEnd,
      orderedDates: longestDates,
      indexMap: new Map(longestDates.map((dt, i) => [dt, i])),
    },
    current: {
      length: curLen,
      startDate: curStart,
      endDate: curEnd,
    },
  };
}

export async function renderStreakCard(config, data, mode) {
  const width = 1280;
  const height = 300;
  const theme = config.theme[mode];
  const textTracker = { regular: '', bold: '' };

  const heading = 'CONTRIBUTION STREAK';
  textTracker.bold += heading;

  const info = analyzeCalendar(data.calendar);
  const weeks = info.weeks.slice(-53);

  const gridX = 68;
  const gridY = 92;
  const sq = 12;
  const gap = 3;
  const pitch = sq + gap; // 15px -> 53*15 - 3 = 792px

  // Month labels above calendar
  const monthLabels = [];
  let lastMonth = -1;
  weeks.forEach((w, wIdx) => {
    const first = w.contributionDays?.[0];
    if (!first?.date) return;
    const m = Number(first.date.split('-')[1]) - 1;
    if (m !== lastMonth) {
      lastMonth = m;
      const label = MONTHS[m] ?? '';
      if (wIdx === 0 || wIdx * pitch > 28) {
        textTracker.regular += label;
        monthLabels.push(
          `<text x="${gridX + wIdx * pitch}" y="${gridY - 12}" font-size="11" font-weight="400" fill="${theme.secondaryText}">${label}</text>`
        );
      }
    }
  });

  // Weekday labels
  const dayNames = [
    { row: 1, label: 'Mon' },
    { row: 3, label: 'Wed' },
    { row: 5, label: 'Fri' },
  ];
  const dayLabels = dayNames
    .map((d) => {
      textTracker.regular += d.label;
      return `<text x="34" y="${gridY + d.row * pitch + 10}" font-size="11" font-weight="400" fill="${theme.secondaryText}">${d.label}</text>`;
    })
    .join('');

  const calSquares = [];
  const streakSquares = [];
  const streakFill = mode === 'light' ? '#E1141A' : '#FF5A5E';
  const streakStroke = mode === 'light' ? '#1E0B0C' : '#FBF3EC';

  weeks.forEach((w, wIdx) => {
    const days = w.contributionDays ?? [];
    days.forEach((d, dIdx) => {
      // Align first partial week properly by day-of-week if needed
      const row =
        wIdx === 0 && days.length < 7 ? 7 - days.length + dIdx : dIdx;
      const x = gridX + wIdx * pitch;
      const y = gridY + row * pitch;
      const lvl = Math.max(0, Math.min(4, d.level ?? 0));
      calSquares.push(
        `<rect class="cal w${wIdx}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${theme.squares[lvl]}" />`
      );

      const sIdx = info.longest.indexMap.get(d.date);
      if (sIdx !== undefined) {
        streakSquares.push(
          `<rect class="stk sk${sIdx}" x="${x - 0.5}" y="${y - 0.5}" width="${sq + 1}" height="${sq + 1}" rx="2.8" fill="${streakFill}" stroke="${streakStroke}" stroke-width="1.3" />`
        );
      }
    });
  });

  const weekDelays = weeks
    .map((_, wIdx) => `.w${wIdx}{animation-delay:${(wIdx * 0.028).toFixed(3)}s;}`)
    .join('');

  const streakCount = Math.max(1, info.longest.orderedDates.length);
  const streakStep = Math.min(0.09, 2.2 / streakCount);
  const streakDelays = info.longest.orderedDates
    .map(
      (_, idx) =>
        `.sk${idx}{animation-delay:${(1.85 + idx * streakStep).toFixed(3)}s;}`
    )
    .join('');

  // Right stats panel
  const panelX = 900;
  const totalStr = formatNumber(info.total);
  const totalRange = `${formatShortDate(info.firstDate, true)} – ${formatShortDate(info.lastDate, true)}`;
  const curStr = `${info.current.length} ${info.current.length === 1 ? 'day' : 'days'}`;
  const curRange =
    info.current.length > 0
      ? `${formatShortDate(info.current.startDate)} – ${formatShortDate(info.current.endDate)}`
      : 'No active streak';
  const longStr = `${info.longest.length} ${info.longest.length === 1 ? 'day' : 'days'}`;
  const longRange =
    info.longest.length > 0
      ? `${formatShortDate(info.longest.startDate)} – ${formatShortDate(info.longest.endDate)}`
      : '—';

  const statBlocks = [
    {
      label: 'TOTAL CONTRIBUTIONS',
      value: totalStr,
      sub: totalRange,
      accent: false,
    },
    {
      label: 'CURRENT STREAK',
      value: curStr,
      sub: curRange,
      accent: false,
    },
    {
      label: 'LONGEST STREAK',
      value: longStr,
      sub: longRange,
      accent: true,
    },
  ];

  const statMarkup = statBlocks
    .map((s, idx) => {
      const y = 66 + idx * 72;
      textTracker.regular += `${s.label}${s.sub}`;
      textTracker.bold += s.value;

      return `
        <g class="st-blk sb${idx}">
          <rect x="${panelX}" y="${y}" width="346" height="60" rx="10" fill="${theme.squares[0]}" stroke="${s.accent ? streakFill : theme.border}" stroke-width="${s.accent ? 1.4 : 1}" />
          <rect x="${panelX + 14}" y="${y + 14}" width="8" height="8" rx="2" fill="${s.accent ? streakFill : theme.squares[2]}" />
          <text x="${panelX + 30}" y="${y + 22}" font-size="10.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(s.label)}</text>
          <text x="${panelX + 14}" y="${y + 46}" font-size="18" font-weight="700" fill="${s.accent ? streakFill : theme.text}">${escapeXml(s.value)}</text>
          <text x="${panelX + 332}" y="${y + 44}" font-size="11" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(s.sub)}</text>
        </g>
      `;
    })
    .join('');

  // Legend below calendar
  const legY = 238;
  const legText1 = 'Less';
  const legText2 = 'More';
  const legText3 = 'Longest streak';
  textTracker.regular += `${legText1}${legText2}${legText3}`;

  const legSquares = theme.squares
    .map(
      (c, i) =>
        `<rect x="${gridX + 38 + i * 15}" y="${legY - 9}" width="11" height="11" rx="2.4" fill="${c}" />`
    )
    .join('');

  const css = `
    .cal { transform-box: fill-box; transform-origin: center; animation: cal-pop 13.5s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    .stk { transform-box: fill-box; transform-origin: center; animation: stk-lit 13.5s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    .st-blk { animation: sb-in 13.5s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    .sb0 { animation-delay: 0.7s; }
    .sb1 { animation-delay: 1.0s; }
    .sb2 { animation-delay: 1.3s; }
    ${weekDelays}
    ${streakDelays}
    @keyframes cal-pop {
      0%, 1% { opacity: 0; transform: scale(0.25); }
      5%, 88% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.3); }
    }
    @keyframes stk-lit {
      0%, 1% { opacity: 0; transform: scale(0.2); }
      4% { opacity: 1; transform: scale(1.26); }
      8%, 85% { opacity: 1; transform: scale(1); }
      92%, 100% { opacity: 0; transform: scale(0.3); }
    }
    @keyframes sb-in {
      0%, 2% { opacity: 0; transform: translateX(10px); }
      8%, 88% { opacity: 1; transform: translateX(0); }
      94%, 100% { opacity: 0; transform: translateX(5px); }
    }
  `;

  const body = `
    ${cardFrame(width, height, theme)}
    <g>
      <rect x="34" y="27" width="12" height="12" rx="3" fill="${theme.squares[3]}" />
      <text x="54" y="38" font-size="14.5" font-weight="700" fill="${theme.text}">${heading}</text>
      ${data.isSample ? sampleBadgeMarkup(width - 34, 22, theme, textTracker) : ''}
    </g>

    <g>${monthLabels.join('')}</g>
    <g>${dayLabels}</g>
    <g>${calSquares.join('')}</g>
    <g>${streakSquares.join('')}</g>

    <g>
      <text x="${gridX}" y="${legY}" font-size="11.5" font-weight="400" fill="${theme.secondaryText}">${legText1}</text>
      ${legSquares}
      <text x="${gridX + 118}" y="${legY}" font-size="11.5" font-weight="400" fill="${theme.secondaryText}">${legText2}</text>
      <rect x="${gridX + 178}" y="${legY - 9.5}" width="12" height="12" rx="2.5" fill="${streakFill}" stroke="${streakStroke}" stroke-width="1.2" />
      <text x="${gridX + 198}" y="${legY}" font-size="11.5" font-weight="400" fill="${theme.secondaryText}">${legText3}</text>
    </g>

    <line x1="878" y1="64" x2="878" y2="262" stroke="${theme.border}" stroke-width="1" />
    ${statMarkup}
  `;

  return finalizeSvg({
    width,
    height,
    title: `${config.header.name} — Contribution Streak`,
    css,
    body,
    textTracker,
  });
}

// ============================================================================
// 7A. PROJECTS HEADING CARD (1280 x 72)
// ============================================================================
export async function renderProjectsHeadingCard(config, mode) {
  const width = 1280;
  const height = 72;
  const theme = config.theme[mode];
  const textTracker = { regular: '', bold: '' };

  const title = (config.projects.title || 'Featured Projects').toUpperCase();
  const count = `${(config.projects.items ?? []).length} repositories`;
  textTracker.bold += title;
  textTracker.regular += count;

  // Decorative 2x2 mosaic logo + 14-square animated pulse strip on right
  const stripCount = 14;
  const stripX = width - 40 - stripCount * 14;
  const stripRects = Array.from({ length: stripCount }, (_, i) => {
    const shade = theme.squares[1 + (i % 4)];
    return `<rect class="ph-sq ps${i}" x="${stripX + i * 14}" y="31" width="10" height="10" rx="2.4" fill="${shade}" />`;
  }).join('');

  const stripDelays = Array.from(
    { length: stripCount },
    (_, i) => `.ps${i}{animation-delay:${(i * 0.07).toFixed(2)}s;}`
  ).join('');

  const css = `
    .ph-sq { transform-box: fill-box; transform-origin: center; animation: ph-pop 10.5s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    ${stripDelays}
    @keyframes ph-pop {
      0%, 1% { opacity: 0.2; transform: scale(0.3); }
      7%, 88% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0.2; transform: scale(0.3); }
    }
  `;

  const body = `
    ${cardFrame(width, height, theme)}
    <g>
      <rect class="ph-sq ps0" x="34" y="25" width="9" height="9" rx="2" fill="${theme.squares[3]}" />
      <rect class="ph-sq ps1" x="45" y="25" width="9" height="9" rx="2" fill="${theme.squares[2]}" />
      <rect class="ph-sq ps2" x="34" y="36" width="9" height="9" rx="2" fill="${theme.squares[1]}" />
      <rect class="ph-sq ps3" x="45" y="36" width="9" height="9" rx="2" fill="${theme.squares[4]}" />
      <text x="68" y="41" font-size="16" font-weight="700" fill="${theme.text}">${escapeXml(title)}</text>
      <text x="${stripX - 18}" y="40" font-size="12" font-weight="400" text-anchor="end" fill="${theme.secondaryText}">${escapeXml(count)}</text>
    </g>
    ${stripRects}
  `;

  return finalizeSvg({
    width,
    height,
    title: `${config.header.name} — ${config.projects.title}`,
    css,
    body,
    textTracker,
  });
}

// ============================================================================
// 7B. PROJECT CARD — half width (630 x 204)
// ============================================================================
export async function renderProjectCard(config, project, index, mode) {
  const width = 630;
  const height = 204;
  const theme = config.theme[mode];
  const textTracker = { regular: '', bold: '' };

  const repo = project.repo || `project-${index + 1}`;
  const descLines = wrapText(project.description || '', 64, 2);
  const lang = project.language || 'Code';
  const langColor = project.languageColor || theme.squares[3];
  const tags = (project.tags ?? []).slice(0, 4);

  textTracker.bold += repo;
  textTracker.regular += `${descLines.join('')}${lang}${tags.join('')}`;

  const duration = (11 + (index % 4) * 0.4).toFixed(1);

  // Decorative 4x2 pixel accent in top-right
  const cornerSquares = [];
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 4; c++) {
      const idx = r * 4 + c;
      const lvl = (idx + index) % 5;
      cornerSquares.push(
        `<rect class="pr-sq pq${idx}" x="${width - 82 + c * 13}" y="${24 + r * 13}" width="9" height="9" rx="2.2" fill="${theme.squares[lvl]}" />`
      );
    }
  }
  const sqDelays = Array.from(
    { length: 8 },
    (_, i) => `.pq${i}{animation-delay:${(i * 0.08).toFixed(2)}s;}`
  ).join('');

  // Tag chips positioned horizontally next to language dot
  const langWidth = 22 + lang.length * 8 + 18;
  let tagX = 32 + langWidth;
  const tagChips = tags
    .map((tag, tIdx) => {
      const chipW = Math.max(46, tag.length * 7.4 + 20);
      if (tagX + chipW > width - 28) return '';
      const x = tagX;
      tagX += chipW + 8;
      return `
        <g class="pr-tag pt${tIdx}">
          <rect x="${x}" y="148" width="${chipW.toFixed(1)}" height="24" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1" />
          <text x="${(x + chipW / 2).toFixed(1)}" y="164" font-size="11.5" font-weight="400" text-anchor="middle" fill="${theme.secondaryText}">${escapeXml(tag)}</text>
        </g>
      `;
    })
    .join('');

  const tagDelays = tags
    .map((_, i) => `.pt${i}{animation-delay:${(0.55 + i * 0.14).toFixed(2)}s;}`)
    .join('');

  const repoIcon = renderIconMarkup('repo', theme.squares[3], {
    x: 32,
    y: 28,
    size: 20,
  });

  const css = `
    .pr-sq { transform-box: fill-box; transform-origin: center; animation: pr-pop ${duration}s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    .pr-txt { animation: pr-in ${duration}s cubic-bezier(0.22,1,0.36,1) infinite backwards; animation-delay: 0.25s; }
    .pr-tag { transform-box: fill-box; transform-origin: center; animation: pr-pop ${duration}s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    ${sqDelays}
    ${tagDelays}
    @keyframes pr-pop {
      0%, 1% { opacity: 0; transform: scale(0.25); }
      8%, 88% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.3); }
    }
    @keyframes pr-in {
      0%, 1% { opacity: 0; transform: translateY(6px); }
      8%, 88% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(3px); }
    }
  `;

  const body = `
    ${cardFrame(width, height, theme)}
    ${repoIcon}
    <text class="pr-txt" x="62" y="44" font-size="18" font-weight="700" fill="${theme.text}">${escapeXml(repo)}</text>
    <g>${cornerSquares.join('')}</g>

    <g class="pr-txt">
      ${descLines
        .map(
          (line, lIdx) =>
            `<text x="32" y="${84 + lIdx * 22}" font-size="13.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(line)}</text>`
        )
        .join('')}
    </g>

    <line x1="32" y1="132" x2="${width - 32}" y2="132" stroke="${theme.border}" stroke-width="1" />

    <g class="pr-txt">
      <rect x="32" y="154" width="11" height="11" rx="3" fill="${langColor}" />
      <text x="50" y="164" font-size="13" font-weight="400" fill="${theme.text}">${escapeXml(lang)}</text>
    </g>
    <g>${tagChips}</g>
  `;

  return finalizeSvg({
    width,
    height,
    title: `${repo} — ${project.description}`,
    css,
    body,
    textTracker,
  });
}

// ============================================================================
// 8. LINK BUTTON CARD — quarter width (305 x 84)
// ============================================================================
export async function renderLinkCard(config, link, index, mode) {
  const width = 305;
  const height = 84;
  const theme = config.theme[mode];
  const textTracker = { regular: '', bold: '' };

  const label = link.label || 'Link';
  const sub = link.sublabel || '';
  textTracker.bold += label;
  textTracker.regular += sub;

  const duration = (10.5 + (index % 4) * 0.35).toFixed(2);
  const iconMarkup = renderIconMarkup(link.icon, theme.squares[3], {
    x: 30,
    y: 30,
    size: 24,
  });

  // Pixel chevron '>' built of 3 tiny squares on the right
  const chevX = width - 34;
  const chevY = 30;

  const css = `
    .lk-sq { transform-box: fill-box; transform-origin: center; animation: lk-pop ${duration}s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    .lk-txt { animation: lk-in ${duration}s cubic-bezier(0.22,1,0.36,1) infinite backwards; animation-delay: 0.2s; }
    .ls0 { animation-delay: 0.05s; }
    .ls1 { animation-delay: 0.25s; }
    .ls2 { animation-delay: 0.37s; }
    .ls3 { animation-delay: 0.49s; }
    @keyframes lk-pop {
      0%, 1% { opacity: 0; transform: scale(0.2); }
      8%, 88% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.25); }
    }
    @keyframes lk-in {
      0%, 1% { opacity: 0; transform: translateX(-6px); }
      8%, 88% { opacity: 1; transform: translateX(0); }
      94%, 100% { opacity: 0; transform: translateX(4px); }
    }
  `;

  const body = `
    ${cardFrame(width, height, theme)}
    <g class="lk-sq ls0">
      <rect x="18" y="18" width="48" height="48" rx="10" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1" />
      ${iconMarkup}
    </g>
    <g class="lk-txt">
      <text x="80" y="38" font-size="15" font-weight="700" fill="${theme.text}">${escapeXml(label)}</text>
      <text x="80" y="57" font-size="11.5" font-weight="400" fill="${theme.secondaryText}">${escapeXml(sub)}</text>
    </g>
    <g>
      <rect class="lk-sq ls1" x="${chevX}" y="${chevY}" width="6" height="6" rx="1.5" fill="${theme.squares[2]}" />
      <rect class="lk-sq ls2" x="${chevX + 6}" y="${chevY + 6}" width="6" height="6" rx="1.5" fill="${theme.squares[3]}" />
      <rect class="lk-sq ls3" x="${chevX}" y="${chevY + 12}" width="6" height="6" rx="1.5" fill="${theme.squares[2]}" />
    </g>
  `;

  return finalizeSvg({
    width,
    height,
    title: `${label} — ${sub}`,
    css,
    body,
    textTracker,
  });
}

// ============================================================================
// 9. FOOTER CARD — "git push origin main" + bar of squares + "Everything up-to-date" (1280 x 104)
// ============================================================================
export async function renderFooterCard(config, mode) {
  const width = 1280;
  const height = 104;
  const theme = config.theme[mode];
  const textTracker = { regular: '', bold: '' };

  const promptChar = '$';
  const cmd = config.footer.command || 'git push origin main';
  const status = config.footer.status || 'Everything up-to-date';
  textTracker.bold += `${promptChar}${status}`;
  textTracker.regular += cmd;

  const barCount = 32;
  const barX = 330;
  const barY = 44;
  const sq = 15;
  const gap = 4.5;
  const pitch = sq + gap; // 19.5px -> 32*19.5 - 4.5 = 619.5px (ends at ~950)

  const trackRects = [];
  const fillRects = [];
  const barDelays = [];

  for (let i = 0; i < barCount; i++) {
    const x = barX + i * pitch;
    const frac = i / (barCount - 1);
    const shadeIdx = frac < 0.25 ? 1 : frac < 0.55 ? 2 : frac < 0.85 ? 3 : 4;
    trackRects.push(
      `<rect x="${x.toFixed(1)}" y="${barY}" width="${sq}" height="${sq}" rx="3.2" fill="${theme.squares[0]}" />`
    );
    fillRects.push(
      `<rect class="f-sq fs${i}" x="${x.toFixed(1)}" y="${barY}" width="${sq}" height="${sq}" rx="3.2" fill="${theme.squares[shadeIdx]}" />`
    );
    barDelays.push(`.fs${i}{animation-delay:${(0.3 + i * 0.06).toFixed(2)}s;}`);
  }

  const doneDelay = (0.3 + barCount * 0.06 + 0.1).toFixed(2);
  const doneX = 980;

  // Crisp pixel checkmark made of 4 small squares
  const checkSquares = `
    <g fill="${theme.squares[3]}">
      <rect x="${doneX}" y="50" width="5" height="5" rx="1.2" />
      <rect x="${doneX + 5}" y="55" width="5" height="5" rx="1.2" />
      <rect x="${doneX + 10}" y="50" width="5" height="5" rx="1.2" />
      <rect x="${doneX + 15}" y="45" width="5" height="5" rx="1.2" />
    </g>
  `;

  const css = `
    .f-cmd { animation: f-in 11s ease-out infinite backwards; }
    .f-sq { transform-box: fill-box; transform-origin: center; animation: f-pop 11s cubic-bezier(0.22,1,0.36,1) infinite backwards; }
    .f-done { animation: f-done 11s cubic-bezier(0.22,1,0.36,1) infinite backwards; animation-delay: ${doneDelay}s; }
    ${barDelays.join('')}
    @keyframes f-in {
      0%, 1% { opacity: 0.2; }
      6%, 89% { opacity: 1; }
      95%, 100% { opacity: 0.2; }
    }
    @keyframes f-pop {
      0%, 1% { opacity: 0; transform: scale(0.2); }
      5% { opacity: 1; transform: scale(1.12); }
      7%, 87% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.2); }
    }
    @keyframes f-done {
      0%, 1% { opacity: 0; transform: translateX(-8px); }
      8%, 85% { opacity: 1; transform: translateX(0); }
      93%, 100% { opacity: 0; transform: translateX(4px); }
    }
  `;

  const body = `
    ${cardFrame(width, height, theme)}
    <g class="f-cmd">
      <text x="36" y="57" font-size="15" font-weight="700" fill="${theme.squares[3]}">${promptChar}</text>
      <text x="54" y="57" font-size="15" font-weight="400" fill="${theme.text}">${escapeXml(cmd)}</text>
    </g>
    <g>${trackRects.join('')}</g>
    <g>${fillRects.join('')}</g>
    <g class="f-done">
      ${checkSquares}
      <text x="${doneX + 28}" y="57" font-size="14.5" font-weight="700" fill="${theme.text}">${escapeXml(status)}</text>
    </g>
  `;

  return finalizeSvg({
    width,
    height,
    title: `${cmd} — ${status}`,
    css,
    body,
    textTracker,
  });
}
