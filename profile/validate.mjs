import { mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CARDS_DIR = resolve(__dirname, 'cards');
const PREVIEW_OUT = resolve(__dirname, 'data', 'previews');
const shouldRaster = process.argv.includes('--raster');

const files = (await readdir(CARDS_DIR))
  .filter((f) => f.endsWith('.svg'))
  .sort();

console.log(`Checking ${files.length} SVG cards...`);
let failures = 0;

if (shouldRaster) {
  await mkdir(PREVIEW_OUT, { recursive: true });
}

for (const f of files) {
  const full = resolve(CARDS_DIR, f);
  const svg = await readFile(full, 'utf8');
  const info = await stat(full);

  const checks = [
    ['svg root', svg.includes('<svg xmlns="http://www.w3.org/2000/svg"')],
    ['closing tag', svg.trim().endsWith('</svg>')],
    ['no script', !/<script/i.test(svg)],
    ['no hover', !/:hover/i.test(svg)],
    ['no external url', !/url\(\s*['"]?https?:/i.test(svg)],
    ['embedded font', svg.includes('data:font/woff2;base64,')],
    ['reduced motion', svg.includes('prefers-reduced-motion: reduce')],
  ];

  for (const [name, ok] of checks) {
    if (!ok) {
      console.error(`FAIL ${f}: ${name}`);
      failures++;
    }
  }

  try {
    const pngBuf = await sharp(Buffer.from(svg)).png().toBuffer();
    if (pngBuf.length < 500) {
      console.error(`FAIL ${f}: rasterized PNG too small (${pngBuf.length}B)`);
      failures++;
    }
  } catch (err) {
    console.error(`FAIL ${f}: rasterize error: ${err.message}`);
    failures++;
  }

  console.log(`OK   ${f.padEnd(28)} ${(info.size / 1024).toFixed(1)} KB`);
}

if (shouldRaster) {
  const sampleCards = [
    'header-light.svg',
    'header-dark.svg',
    'about-light.svg',
    'stack-light.svg',
    'stats-light.svg',
    'languages-light.svg',
    'streak-dark.svg',
    'projects-heading-dark.svg',
    'project-1-dark.svg',
    'link-1-light.svg',
    'link-2-light.svg',
    'footer-dark.svg',
  ];
  for (const f of sampleCards) {
    const svg = await readFile(resolve(CARDS_DIR, f));
    await sharp(svg)
      .png()
      .toFile(resolve(PREVIEW_OUT, f.replace('.svg', '.png')));
  }
  console.log(`Rasterized ${sampleCards.length} preview PNGs into profile/data/previews/`);
}

if (failures > 0) {
  console.error(`Validation failed with ${failures} issue(s).`);
  process.exit(1);
}
console.log('All SVG cards passed validation.');
