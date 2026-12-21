import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import subsetFont from 'subset-font';

const require = createRequire(import.meta.url);

let fontBuffersPromise = null;

async function loadJetBrainsMonoBuffers() {
  if (!fontBuffersPromise) {
    fontBuffersPromise = (async () => {
      const pkgPath = require.resolve('@fontsource/jetbrains-mono/package.json');
      const filesDir = join(dirname(pkgPath), 'files');
      const regularPath = join(
        filesDir,
        'jetbrains-mono-latin-400-normal.woff2'
      );
      const boldPath = join(filesDir, 'jetbrains-mono-latin-700-normal.woff2');
      const [regular, bold] = await Promise.all([
        readFile(regularPath),
        readFile(boldPath),
      ]);
      return { regular, bold };
    })();
  }
  return fontBuffersPromise;
}

function uniqueChars(text) {
  return [...new Set([...String(text ?? '')])].sort().join('');
}

/**
 * Generates @font-face CSS blocks containing JetBrains Mono subsetted
 * strictly to the characters used in this SVG card.
 */
export async function buildEmbeddedFontCss({ regularText = '', boldText = '' }) {
  const { regular, bold } = await loadJetBrainsMonoBuffers();
  const blocks = [];

  const regChars = uniqueChars(regularText);
  if (regChars.length > 0) {
    const subset = await subsetFont(regular, regChars, {
      targetFormat: 'woff2',
    });
    const b64 = Buffer.from(subset).toString('base64');
    blocks.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;src:url(data:font/woff2;base64,${b64}) format('woff2');}`
    );
  }

  const boldChars = uniqueChars(boldText);
  if (boldChars.length > 0) {
    const subset = await subsetFont(bold, boldChars, {
      targetFormat: 'woff2',
    });
    const b64 = Buffer.from(subset).toString('base64');
    blocks.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;src:url(data:font/woff2;base64,${b64}) format('woff2');}`
    );
  }

  return blocks.join('\n');
}
