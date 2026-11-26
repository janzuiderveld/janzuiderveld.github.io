import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const source = fileURLToPath(new URL('../', import.meta.url));
const origin = 'https://warana.xyz';
const base = '/read/';
const siteTitle = 'Warana Studio';
const artist = 'Jan Zuiderveld';
// Explicit public allowlist. Do not export unpublished assets, backups, or development notes.
const works = [
  ['personal-audio-guide', 'Personal Audio Guide', 'guide', 'audio-guide/audio_guide_text.txt'],
  ['biodiesellm', 'B10d13$3L-LLM', 'biodiesellm', 'biodiesellm/biodiesellm_text.txt'],
  ['vending-machine-organoid', 'Vending Machine Organoid', 'vending', 'vending/vending_text.txt'],
  ['life-on', 'Life on _', 'camera', 'camera/camera_text.txt'],
  ['coffee-machine', 'Coffee Machine', 'coffee', 'coffee/coffee_text.txt'],
  ['copy-machine', 'Copy Machine', 'copy', 'copy/copy_text.txt'],
  ['microwave', 'Microwave', 'microwave', 'microwave/microwave_text.txt'],
  ['this-is-not-a-fish', 'This is not a fish', 'fish', 'fish/fish_text.txt'],
  ['conversations-beyond-the-ordinary', 'Conversations Beyond the Ordinary', 'conversations-beyond-the-ordinary', 'conversations/conversations_text.txt'],
  ['shedrick', 'Shedrick', 'shedrick', 'shedrick/shedrick_text.txt'],
  ['touching-distance', 'Touching Distance', 'touching', 'touching/touching_text.txt', false],
  ['lasers', 'Lasers', 'lasers', 'lasers/lasers_text.txt', false],
];
const route = slug => slug ? `${base}${slug}/` : base;
const visual = hash => `${origin}/#/${hash}`;
const xml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const publicUrl = value => {
  const target = String(value).trim();
  if (/^\/(?![\\/])/.test(target)) return target;
  try {
    const parsed = new URL(target);
    return ['https:', 'http:', 'mailto:'].includes(parsed.protocol) ? parsed.href : '';
  } catch { return ''; }
};
const anchor = (label, href) => publicUrl(href) ? `<a href="${xml(publicUrl(href))}">${xml(label)}</a>` : xml(label);
const mdUrl = url => {
  const safe = publicUrl(url);
  return safe.startsWith('/') ? origin + safe : safe;
};
const mdLink = (label, url) => `[${label.replace(/[\[\]]/g, '\\$&')}](<${mdUrl(url)}>)`;

export const renderInline = s => {
  const rx = /\[{1,2}([^\[\]\n]+)\]{1,2}\(([^\s()]+)\)|\/\/([^\n]+?)\/\//g;
  let idx = 0;
  let result = '';
  for (const m of s.matchAll(rx)) {
    result += xml(s.slice(idx, m.index));
    result += m[3] ? `<em>${xml(m[3])}</em>` : anchor(m[1], m[2]);
    idx = m.index + m[0].length;
  }
  return result + xml(s.slice(idx));
};
const markdownText = value => value
  .replace(/\[\[([^\]\n]+)\]\]\(([^\s()]+)\)/g, (_, label, url) => mdLink(label, url))
  .replace(/(?<!:)\/\/([^\n]+?)\/\//g, '*$1*');
const paragraphs = value => value.trim().split(/\r?\n[ \t]*\r?\n/).filter(Boolean);
const prose = value => ({ html: paragraphs(value).map(p => `<p>${renderInline(p.trim().replace(/\r?\n/g, ' '))}</p>`).join('\n'), md: markdownText(value.trim()) });
const section = (heading, part) => ({ html: `<section><h2>${xml(heading)}</h2>\n${part.html}\n</section>`, md: `## ${heading}\n\n${part.md}` });
const links = (entries) => ({
  html: `<ul>\n${entries.map(([label, href]) => `<li>${anchor(label, href)}</li>`).join('\n')}\n</ul>`,
  md: entries.map(([label, href]) => '- ' + mdLink(label, href)).join('\n'),
});

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  const endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  text = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) endCell();
    else if (char === '\n' && !quoted) endRow();
    else cell += char;
  }
  if (quoted) throw new Error('Unclosed quote in public CSV');
  if (cell || row.length) endRow();
  const [headers = [], ...data] = rows;
  return data.map(values => Object.fromEntries(headers.map((key, i) => [key, values[i] ?? ''])));
}
const asset = path => readFile(join(source, 'src/assets', path), 'utf8');
const csv = async name => parseCsv(await readFile(join(source, 'public', name + '.csv'), 'utf8'));
const table = (rows, columns, label) => {
  const asHtml = (row, col) => col === 'title' && publicUrl(row.url) ? anchor(row[col], row.url) : xml(row[col]);
  const asMd = (row, col) => col === 'title' && publicUrl(row.url) ? mdLink(row[col], row.url) : row[col];
  const mdCell = v => v.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  return {
    html: `<div class="table"><table><caption>${xml(label)}</caption><thead><tr>${columns.map(([, name]) => `<th scope="col">${xml(name)}</th>`).join('')}</tr></thead><tbody>\n${rows.map(r => `<tr>${columns.map(([key]) => `<td>${asHtml(r, key)}</td>`).join('')}</tr>`).join('\n')}\n</tbody></table></div>`,
    md: ['| ' + columns.map(([, name]) => name).join(' | ') + ' |', '| ' + columns.map(() => '---').join(' | ') + ' |', ...rows.map(r => '| ' + columns.map(([key]) => mdCell(asMd(r, key))).join(' | ') + ' |')].join('\n')
  };
};
const columns = [['year', 'Year'], ['title', 'Title'], ['venue', 'Venue'], ['location', 'Location']];
const descriptions = {
  'coffee-machine': ['Work record at FACT (2023)', 'https://www.fact.co.uk/artwork/coffee-machine-2023'],
};
const styles = `html{color-scheme:light dark}body{font:1.05rem/1.65 system-ui,sans-serif;max-width:76ch;margin:auto;padding:1.5rem}h1,h2{line-height:1.2;overflow-wrap:anywhere}nav,footer{display:flex;flex-wrap:wrap;gap:.65rem 1.25rem}footer{margin-top:2.5rem;padding-top:1rem;border-top:1px solid #888}main{margin-top:2rem}a{text-underline-offset:.15em}caption{text-align:left;font-weight:600}td,th{padding:.3rem .65rem;text-align:left;vertical-align:top;border-bottom:1px solid #8886}.table{overflow:auto}table{border-collapse:collapse}p,li,td{overflow-wrap:anywhere}`;
const packagePage = (slug, title, hash, parts, indexable = true) => ({
  slug, title, visual: visual(hash), url: origin + route(slug), markdown: origin + route(slug) + 'index.md', indexable, parts
});
const footer = page => `<footer aria-label="Other formats"><a href="index.md">Markdown</a><a href="/llms.txt">Agent index</a><a href="/read/catalog.json">JSON catalog</a>${anchor('Original visual edition', page.visual)}</footer>`;
const html = page => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${xml(page.slug ? page.title + ' | ' + siteTitle : page.title)}</title>
<meta name="description" content="${xml(page.title + ' — readable edition of Warana Studio’s public website.')}">
<link rel="canonical" href="${page.url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${siteTitle}">
<meta property="og:title" content="${xml(page.title)}">
<meta property="og:url" content="${page.url}">
<link rel="alternate" type="text/markdown" href="index.md" title="Markdown">
${page.indexable ? '' : '<meta name="robots" content="noindex,follow">'}
<style>${styles}</style>
</head>
<body>
<nav aria-label="Main"><a href="/read/">Warana · Text edition</a><a href="/read/about/">About</a><a href="/read/upcoming/">Upcoming</a><a href="/">ASCII edition</a></nav>
<main>
<h1>${xml(page.title)}</h1>
${page.parts.map(p => p.html).join('\n')}
</main>
${footer(page)}
</body>
</html>
`;
const markdown = page => `# ${page.title}\n\nHTML: ${page.url}\nVisual edition: ${page.visual}\n\n${page.parts.map(p => p.md).join('\n\n')}\n`;
const put = async (out, path, value) => {
  const f = join(out, path);
  await mkdir(dirname(f), { recursive: true });
  await writeFile(f, value, 'utf8');
};
const has = async file => readFile(file, 'utf8').catch(e => { if (e.code === 'ENOENT') return ''; throw e; });
const stablePdf = async (out, stem) => {
  const list = await readdir(join(out, 'assets')).catch(e => { if (e.code === 'ENOENT') return []; throw e; });
  const name = list.find(n => n.startsWith(stem + '-') && n.endsWith('.pdf'));
  return name ? '/assets/' + encodeURIComponent(name) : '';
};

export async function buildReadable(out) {
  const intro = await asset('studio-intro.txt');
  const programs = await csv('selected_presentations');
  const full = await csv('all_presentations');
  const awards = await csv('selected_awards');
  const pubs = await csv('selected_publications');
  const calendar = (await csv('upcoming_exhibitions')).filter(r => r.title);
  const cv = await stablePdf(out, 'CV_minimal_NOV25');
  const paper = await stablePdf(out, 'Algorithm_Technical_Paper');
  const projects = await Promise.all(works.map(async ([slug, title, hash, file, indexable = true]) => {
    const parts = [prose(await asset(file))];
    if (slug === 'personal-audio-guide') parts.push(section('Text from the installation', prose(await asset('audio-guide/public-callout.txt'))));
    if (slug === 'copy-machine' && paper) parts.push(section('Documentation', links([['Technical Paper (PDF)', paper]])));
    if (descriptions[slug]) parts.push(section('External documentation', links([descriptions[slug]])));
    return packagePage(slug, title, hash, parts, indexable);
  }));
  const about = packagePage('about', 'About Warana', 'about', [
    prose(intro), section('Approach', prose(await asset('studio-approach.txt'))),
    section('Contact and profile', links([[artist + ' · jan@warana.xyz', 'mailto:jan@warana.xyz'], ['Instagram', 'https://www.instagram.com/warana.xyz'], ...(cv ? [['CV (PDF)', cv]] : [])])),
    section('Selected presentations', table(programs, columns, 'Selected presentations')),
    links([['All presentations', route('presentations')]]),
    section('Selected awards', table(awards, [['year', 'Year'], ['title', 'Title'], ['organization', 'Organization']], 'Selected awards')),
    section('Selected publications', table(pubs, [['year', 'Year'], ['title', 'Title'], ['venue', 'Venue']], 'Selected publications'))
  ]);
  const upcoming = packagePage('upcoming', 'Upcoming and ongoing', 'up', [
    table(calendar, [['title', 'Work'], ['subtitle', 'Event'], ['location', 'Location'], ['date_range', 'Dates as listed']], 'Upcoming and ongoing')
  ]);
  const talks = packagePage('presentations', 'All presentations', 'presentations', [table(full, columns, 'All presentations')]);
  const construction = packagePage('construction', 'Under construction', 'construction', [prose('This page is under [construction]. Please check back soon. If in need of more info, contact me at jan@warana.xyz or janzuiderveld@gmail.com')], false);
  const demo = packagePage('vending-demo', 'Vending demo video', 'vending-demo', [links([['Vending demo video on Vimeo', 'https://player.vimeo.com/video/1179367379'], ['Vending Machine Organoid', route('vending-machine-organoid')]])], false);
  const index = packagePage('', siteTitle + ' · Text edition', '', [
    prose(intro), prose('The public text of the Warana site, readable without JavaScript. Individual pages are the best links for citing specific works. Each has a Markdown version and a link to its visual edition.'),
    section('Works', links(projects.filter(p => p.indexable).map(p => [p.title, route(p.slug)]))),
    section('Studio and archive', links([about, upcoming, talks].map(p => [p.title, route(p.slug)]))),
    section('Other public pages and formats', links([
      ...[...projects.filter(p => !p.indexable), construction, demo].map(p => [p.title, route(p.slug)]),
      ['WhatsApp privacy policy', '/whatsapp-privacy.html'], ['Agent index', '/llms.txt'],
      ['All public text in one file', '/llms-full.txt'], ['JSON catalog', '/read/catalog.json'],
    ]))
  ]);
  const pages = [index, ...projects, about, upcoming, talks, construction, demo];
  for (const page of pages) {
    await put(out, route(page.slug).slice(1) + 'index.html', html(page));
    await put(out, route(page.slug).slice(1) + 'index.md', markdown(page));
  }
  // Generate normal links in the initial home page for no-JS readers and failed app loads.
  const home = await has(join(out, 'index.html'));
  if (home) {
    const marker = '<!-- WARANA_PUBLIC_WORK_LINKS -->';
    if (!home.includes(marker)) throw new Error('The homepage is missing its text index marker');
    const homeLinks = [
      ...projects.filter(p => p.indexable).map(p => [p.title, route(p.slug)]),
      ...[about, upcoming, talks].map(p => [p.title, route(p.slug)]),
    ];
    const content = [
      prose(paragraphs(intro)[0]).html,
      '<nav aria-label="Works and studio text">',
      links(homeLinks).html,
      '</nav>',
    ].join('\n');
    await put(out, 'index.html', home.replace(marker, () => content));
  }

  const listed = pages.filter(p => p.indexable);
  await put(out, 'read/catalog.json', JSON.stringify({
    publisher: siteTitle, language: 'en', visualHome: origin + '/', textHome: index.url,
    pages: pages.map(({ slug, title, url, markdown, visual, indexable }) => ({ slug, title, url, markdown, visual, indexable })),
  }, null, 2) + '\n');
  await put(out, 'llms.txt', `# ${siteTitle}\n\n> Public website of Warana, the artistic research studio initiated by Jan Zuiderveld. These links mirror the official site text in formats that do not require JavaScript.\n\nFor citations, use the per-page HTML URL given at the top of each Markdown page. For curatorial, commissioning or other inquiries, see About.\n\n## Studio\n\n${links([index, about, upcoming, talks].map(p => [p.title, p.markdown])).md}\n\n## Works\n\n${links(projects.filter(p => p.indexable).map(p => [p.title, p.markdown])).md}\n\n## Optional\n\n${links([['Full text', '/llms-full.txt'], ['JSON catalog', '/read/catalog.json'], ['ASCII edition', origin + '/']]).md}\n`);
  await put(out, 'llms-full.txt', pages.map(markdown).join('\n---\n\n'));
  await put(out, 'sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + [origin + '/', ...listed.map(p => p.url)].map(url => '  <url><loc>' + xml(url) + '</loc></url>').join('\n') + '\n</urlset>\n');
  const robots = await has(join(out, 'robots.txt'));
  if (!robots.split(/\r?\n/).some(l => l.trim().toLowerCase() === `sitemap: ${origin}/sitemap.xml`)) {
    await put(out, 'robots.txt', (robots.trimEnd() ? robots.trimEnd() + '\n\n' : '') + `Sitemap: ${origin}/sitemap.xml\n`);
  }
  return pages;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const pages = await buildReadable(resolve(process.argv[2] ?? join(source, 'dist')));
  console.log(`Generated ${pages.length} readable Warana pages, Markdown, JSON and discovery files.`);
}
