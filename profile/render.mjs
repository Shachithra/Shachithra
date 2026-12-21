import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  renderAboutCard,
  renderFooterCard,
  renderHeaderCard,
  renderLanguagesCard,
  renderLinkCard,
  renderProjectCard,
  renderProjectsHeadingCard,
  renderStackCard,
  renderStatsCard,
  renderStreakCard,
} from './lib/cards.mjs';
import { buildPortraitGrid } from './lib/portrait.mjs';
import { buildSampleGithubData } from './lib/sample-data.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const CONFIG_PATH = resolve(__dirname, 'config.json');
const DATA_PATH = resolve(__dirname, 'data', 'github.json');
const CARDS_DIR = resolve(__dirname, 'cards');
const README_PATH = resolve(ROOT, 'README.md');

async function loadGithubData(config) {
  try {
    const raw = await readFile(DATA_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...parsed, isSample: false };
  } catch {
    return buildSampleGithubData(config.github?.username);
  }
}

function pictureTag(name, alt, widthAttr) {
  return [
    `<picture>`,
    `  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg">`,
    `  <source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg">`,
    `  <img alt="${alt.replace(/"/g, '&quot;')}" src="profile/cards/${name}-light.svg" width="${widthAttr}">`,
    `</picture>`,
  ].join('\n');
}

function linkedPictureTag(name, alt, widthAttr, href) {
  return `<a href="${href}">\n${pictureTag(name, alt, widthAttr)}\n</a>`;
}

function buildReadme(config) {
  const projects = (config.projects?.items ?? []).slice(0, 4);
  const links = (config.links ?? []).slice(0, 4);

  const projectRows = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects.slice(i, i + 2);
    const itemsHtml = pair
      .map((p, offset) => {
        const num = i + offset + 1;
        return linkedPictureTag(
          `project-${num}`,
          `${p.repo}: ${p.description}`,
          '49%',
          p.url
        );
      })
      .join('\n&nbsp;\n');
    projectRows.push(`<p align="center">\n${itemsHtml}\n</p>`);
  }

  const linksRow = links
    .map((l, idx) =>
      linkedPictureTag(
        `link-${idx + 1}`,
        `${l.label} (${l.sublabel})`,
        '23%',
        l.url
      )
    )
    .join('\n&nbsp;\n');

  return [
    `<p align="center">`,
    pictureTag(
      'header',
      `${config.header.name} — ${config.header.role} based in ${config.header.location}`,
      '100%'
    ),
    `</p>`,
    ``,
    `<p align="center">`,
    pictureTag('about', `About ${config.header.name} git log`, '100%'),
    `</p>`,
    ``,
    `<p align="center">`,
    pictureTag('stack', `${config.header.name} tech stack`, '100%'),
    `</p>`,
    ``,
    `<p align="center">`,
    pictureTag('stats', `${config.header.name} GitHub stats`, '49%'),
    `&nbsp;`,
    pictureTag('languages', `${config.header.name} top programming languages`, '49%'),
    `</p>`,
    ``,
    `<p align="center">`,
    pictureTag('streak', `${config.header.name} GitHub contribution calendar and streak`, '100%'),
    `</p>`,
    ``,
    `<p align="center">`,
    pictureTag('projects-heading', config.projects?.title || 'Featured Projects', '100%'),
    `</p>`,
    ``,
    ...projectRows.flatMap((row) => [row, ``]),
    `<p align="center">`,
    linksRow,
    `</p>`,
    ``,
    `<p align="center">`,
    pictureTag(
      'footer',
      `${config.footer.command} — ${config.footer.status}`,
      '100%'
    ),
    `</p>`,
    ``,
  ].join('\n');
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
  const data = await loadGithubData(config);

  const photoPath = resolve(ROOT, config.header.photo || 'avatar.jpg');
  const portraitGrid = await buildPortraitGrid(
    photoPath,
    config.header.photoCrop,
    40
  );

  await mkdir(CARDS_DIR, { recursive: true });

  const tasks = [];
  const modes = ['light', 'dark'];

  for (const mode of modes) {
    tasks.push({
      file: `header-${mode}.svg`,
      render: () => renderHeaderCard(config, portraitGrid, mode),
    });
    tasks.push({
      file: `about-${mode}.svg`,
      render: () => renderAboutCard(config, mode),
    });
    tasks.push({
      file: `stack-${mode}.svg`,
      render: () => renderStackCard(config, mode),
    });
    tasks.push({
      file: `stats-${mode}.svg`,
      render: () => renderStatsCard(config, data, mode),
    });
    tasks.push({
      file: `languages-${mode}.svg`,
      render: () => renderLanguagesCard(config, data, mode),
    });
    tasks.push({
      file: `streak-${mode}.svg`,
      render: () => renderStreakCard(config, data, mode),
    });
    tasks.push({
      file: `projects-heading-${mode}.svg`,
      render: () => renderProjectsHeadingCard(config, mode),
    });

    const projects = (config.projects?.items ?? []).slice(0, 4);
    projects.forEach((project, idx) => {
      tasks.push({
        file: `project-${idx + 1}-${mode}.svg`,
        render: () => renderProjectCard(config, project, idx, mode),
      });
    });

    const links = (config.links ?? []).slice(0, 4);
    links.forEach((link, idx) => {
      tasks.push({
        file: `link-${idx + 1}-${mode}.svg`,
        render: () => renderLinkCard(config, link, idx, mode),
      });
    });

    tasks.push({
      file: `footer-${mode}.svg`,
      render: () => renderFooterCard(config, mode),
    });
  }

  for (const task of tasks) {
    const svg = await task.render();
    await writeFile(resolve(CARDS_DIR, task.file), svg, 'utf8');
  }

  const readme = buildReadme(config);
  await writeFile(README_PATH, readme, 'utf8');

  console.log(
    `Rendered ${tasks.length} SVG cards into profile/cards/ and updated README.md (${data.isSample ? 'sample data' : 'live GitHub data'}).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
