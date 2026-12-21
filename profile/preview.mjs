import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const CONFIG_PATH = resolve(__dirname, 'config.json');
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
};

function renderReadmeStack(config, mode) {
  const projects = (config.projects?.items ?? []).slice(0, 4);
  const links = (config.links ?? []).slice(0, 4);
  const ts = Date.now();
  const img = (name, alt, width) =>
    `<img alt="${alt}" src="/profile/cards/${name}-${mode}.svg?v=${ts}" width="${width}" />`;

  const projectRows = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects.slice(i, i + 2);
    projectRows.push(
      `<div class="row-2">${pair
        .map(
          (p, o) =>
            `<a href="${p.url}" target="_blank" rel="noreferrer">${img(`project-${i + o + 1}`, p.repo, '100%')}</a>`
        )
        .join('')}</div>`
    );
  }

  const linkRow = `<div class="row-4">${links
    .map(
      (l, i) =>
        `<a href="${l.url}" target="_blank" rel="noreferrer">${img(`link-${i + 1}`, l.label, '100%')}</a>`
    )
    .join('')}</div>`;

  return `
    <div class="gh-readme gh-${mode}">
      <div class="gh-topbar">
        <span class="gh-dot"></span>
        <span>${config.github.username} / <strong>README.md</strong></span>
        <span class="gh-badge">${mode.toUpperCase()} MODE · 896px GitHub README width</span>
      </div>
      <div class="markdown-body">
        <div class="row-1">${img('header', 'Header', '100%')}</div>
        <div class="row-1">${img('about', 'About', '100%')}</div>
        <div class="row-1">${img('stack', 'Tech Stack', '100%')}</div>
        <div class="row-2">
          ${img('stats', 'Stats', '100%')}
          ${img('languages', 'Languages', '100%')}
        </div>
        <div class="row-1">${img('streak', 'Streak', '100%')}</div>
        <div class="row-1">${img('projects-heading', 'Projects', '100%')}</div>
        ${projectRows.join('\n')}
        ${linkRow}
        <div class="row-1">${img('footer', 'Footer', '100%')}</div>
      </div>
    </div>
  `;
}

function buildHtml(config) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>GitHub Profile README Preview — ${config.header.name}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #1a1617;
      color: #f4ecea;
      padding: 24px 16px 64px;
    }
    .toolbar {
      max-width: 960px;
      margin: 0 auto 24px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      background: #241b1c;
      border: 1px solid #3c2a2c;
      border-radius: 12px;
    }
    .toolbar h1 {
      font-size: 15px;
      margin: 0;
      font-weight: 600;
    }
    .controls { display: flex; gap: 8px; }
    button {
      background: #2f2224;
      color: #f4ecea;
      border: 1px solid #4c3638;
      border-radius: 8px;
      padding: 7px 14px;
      font-size: 13px;
      cursor: pointer;
    }
    button.active {
      background: #E1141A;
      border-color: #E1141A;
      color: #fff;
      font-weight: 600;
    }
    .stage {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 36px;
    }
    .gh-readme {
      width: 100%;
      max-width: 960px;
      border-radius: 10px;
      overflow: hidden;
      box-shadow: 0 18px 48px rgba(0,0,0,0.35);
    }
    .gh-light {
      background: #ffffff;
      border: 1px solid #d0d7de;
      color: #1f2328;
    }
    .gh-dark {
      background: #0d1117;
      border: 1px solid #30363d;
      color: #e6edf3;
    }
    .gh-topbar {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 18px;
      font-size: 12.5px;
      border-bottom: 1px solid rgba(128,128,128,0.22);
    }
    .gh-dot {
      width: 8px;
      height: 8px;
      border-radius: 2px;
      background: #E1141A;
    }
    .gh-badge {
      margin-left: auto;
      font-size: 11px;
      opacity: 0.7;
    }
    .markdown-body {
      max-width: 896px;
      margin: 0 auto;
      padding: 28px 16px 32px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .markdown-body img {
      display: block;
      width: 100%;
      height: auto;
    }
    .row-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 2%;
    }
    .row-4 {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 2.66%;
    }
    .row-2 a, .row-4 a { display: block; text-decoration: none; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <div class="toolbar">
    <h1>GitHub Profile README Preview — ${config.header.name}</h1>
    <div class="controls">
      <button id="btn-both" class="active" onclick="setView('both')">Light &amp; Dark</button>
      <button id="btn-light" onclick="setView('light')">Light Only</button>
      <button id="btn-dark" onclick="setView('dark')">Dark Only</button>
      <button onclick="location.reload()">Replay Animations</button>
    </div>
  </div>
  <div class="stage">
    <div id="wrap-light" style="width:100%;display:flex;justify-content:center;">
      ${renderReadmeStack(config, 'light')}
    </div>
    <div id="wrap-dark" style="width:100%;display:flex;justify-content:center;">
      ${renderReadmeStack(config, 'dark')}
    </div>
  </div>
  <script>
    function setView(mode) {
      document.getElementById('wrap-light').classList.toggle('hidden', mode === 'dark');
      document.getElementById('wrap-dark').classList.toggle('hidden', mode === 'light');
      document.getElementById('btn-both').classList.toggle('active', mode === 'both');
      document.getElementById('btn-light').classList.toggle('active', mode === 'light');
      document.getElementById('btn-dark').classList.toggle('active', mode === 'dark');
    }
  </script>
</body>
</html>`;
}

const server = createServer(async (req, res) => {
  try {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
      res.end(buildHtml(config));
      return;
    }

    const safeRel = urlPath.replace(/^\/+/, '');
    const filePath = resolve(ROOT, safeRel);
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    const content = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(content);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview server running at http://localhost:${PORT}`);
});
