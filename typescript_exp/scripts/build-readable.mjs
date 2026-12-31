import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const source = fileURLToPath(new URL('../', import.meta.url));
const origin = 'https://warana.xyz';
const base = '/read/';
const siteTitle = new URL(origin).hostname;
const artist = 'Jan Zuiderveld';
const homeTitle = artist + ' · ' + siteTitle;
// Explicit public allowlist. Do not export unpublished assets, backups, or development notes.
const route = slug => slug ? `${base}${slug}/` : base;
const visual = path => origin + path;
const xml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const publicUrl = value => {
  const target = String(value).trim();
  if (/^\/(?![\\/])/.test(target)) return target;
  try {
    const parsed = new URL(target);
    return ['https:', 'http:', 'mailto:'].includes(parsed.protocol) ? parsed.href : '';
  } catch { return ''; }
};
const anchor = (label, href) => {
  const safe = publicUrl(href);
  if (!safe) return xml(label);
  const a = `<a href="${xml(safe)}">${xml(label)}</a>`;
  return safe.startsWith('mailto:') ? `<!--email_off-->${a}<!--/email_off-->` : a;
};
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
// The text is transcribed from the published PDFs, including the original page numbers.
// Verify the source at build time so an updated document cannot silently leave a stale transcript.
const pdfEditions = [
  {label:'CV (plain text)', text:'cv.txt', file:'src/assets/Jan-Zuiderveld-CV.pdf', pdf:'jzuiderveld_CV.pdf',
    sha256:'b9037316b6ac0da8fd082a85bb6bc768008c64b183d663c1103b7e8acbbe999e'},
  {label:'Master’s thesis, 2023 (plain text)', text:'thesis-2023.txt', file:'../docs/Jan_Thesis_MMu.pdf', pdf:'Jan_Thesis_MMu.pdf',
    sha256:'f0f60994a566ab9806393c9411e20c7c4a053818cdd9aa77fdb3699143283dd8'},
];

async function documentText({file, text, sha256}) {
  const digest = createHash('sha256').update(await readFile(join(source, file))).digest('hex');
  if (digest !== sha256) throw Error(`The PDF changed. Refresh documents/${text} and its source checksum.`);
  return asset('documents/' + text);
}

const csv = async name => parseCsv(await readFile(join(source, 'public', name + '.csv'), 'utf8'));
const table = (rows, columns, label, workLinks) => {
  const asHtml = (row, col) => col === 'work' ? workLinks(row[col], anchor) : col === 'title' && publicUrl(row.url) ? anchor(row[col], row.url) : xml(row[col]);
  const asMd = (row, col) => col === 'work' ? workLinks(row[col], mdLink) : col === 'title' && publicUrl(row.url) ? mdLink(row[col], row.url) : row[col];
  const mdCell = v => v.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  return {
    html: `<div class="table"><table><caption>${xml(label)}</caption><thead><tr>${columns.map(([, name]) => `<th scope="col">${xml(name)}</th>`).join('')}</tr></thead><tbody>\n${rows.map(r => `<tr>${columns.map(([key]) => `<td>${asHtml(r, key)}</td>`).join('')}</tr>`).join('\n')}\n</tbody></table></div>`,
    md: ['| ' + columns.map(([, name]) => name).join(' | ') + ' |', '| ' + columns.map(() => '---').join(' | ') + ' |', ...rows.map(r => '| ' + columns.map(([key]) => mdCell(asMd(r, key))).join(' | ') + ' |')].join('\n')
  };
};
// Keep links tied to a specific edition. An event title can recur with different works.
const editionKey = ({year,title}) => JSON.stringify([String(year), title]);
const archiveSources = records => {
  const presentations = new Map(), awards = new Map();
  const connect = (index, row, url) => {
    // Keep the public CSV (also rendered by the ASCII site) unchanged.
    // Accept the original and the verified exhibition name during a correction.
    for (const title of new Set([row.title, row.sourceTitle].filter(Boolean))) {
      const key = editionKey({year:row.year,title});
      if (index.has(key)) throw new Error('Duplicate archive source for ' + key);
      index.set(key, {title:row.title,work:row.work,url});
    }
  };
  const keyed = new Map();
  const documents = records.map(({presentations: shows = [], awards: prizes = [], key, ...reference}) => {
    if (key) {
      if (keyed.has(key)) throw Error('Duplicate reference key: ' + key);
      keyed.set(key,reference);
    }
    for (const row of shows) connect(presentations, row, reference.url);
    for (const row of prizes) connect(awards, row, reference.url);
    return reference;
  });
  const supplement = (rows, index) => rows.map(row => {
    const match = index.get(editionKey(row));
    if (!match) return row;
    const updated = {...row, title:match.title, url:row.url || match.url};
    if (match.work && (!row.work || row.work === '-')) updated.work = match.work;
    return updated;
  });
  const cite = key => {
    if (!keyed.has(key)) throw Error('Missing reference: ' + key);
    return keyed.get(key);
  };
  return {documents, cite, presentations: rows => supplement(rows, presentations), awards: rows => supplement(rows, awards)};
};
const columns = [['year', 'Year'], ['title', 'Title'], ['work', 'Work'], ['venue', 'Venue'], ['location', 'Location']];

const studio = siteTitle + ' is an artistic studio and evolving host organism for embodied algorithms, initiated by Jan Zuiderveld.';
const encounters = 'A vending machine exercises the right to refuse service. A photocopier takes liberties with your drawing. A museum guide leaves the exhibition in possession of your voice.';
const disclosure = 'Generated by a language model at Jan Zuiderveld’s request. It was given permission to say “I”.';
const email = ['jan@warana.xyz', 'mailto:jan@warana.xyz'];
const local = page => route(page.slug);
const linkTo = page => [page.title, local(page)];
const asLinks = pages => links(pages.map(linkTo));
const label = (text, name = 'note') => ({ html: `<p class="${name}">${xml(text)}</p>`, md: text });
const combine = (...parts) => ({ html: parts.map(p => p.html).join('\n'), md: parts.map(p => p.md).join('\n\n') });
const folded = (title, part) => ({
  html: `<details><summary>${xml(title)}</summary>${part.html}</details>`,
  md: `## ${title}\n\n${part.md}`,
});
// The index alone is translated. Every full article and work remains at one
// English URL. Mark that change in language before following the link.
const englishLink = (title, href, originalTitle = false) =>
  `<a href="${xml(href)}" hreflang="en"${originalTitle ? ' lang="en"' : ''}>${xml(title)}</a>&nbsp;<small lang="en">[EN]</small>`;
const summaries = (entries, translations) => {
  const item = page => {
    const title = translations ? englishLink(...linkTo(page),true) : anchor(...linkTo(page));
    const text = translations ? translations[page.slug] : page.summary;
    return {
      html: `<li>${title}<p>${xml(text)}</p></li>`,
      md: `- ${mdLink(...linkTo(page))}${translations ? ' [EN]' : ''} ${text}`,
    };
  };
  const rows = entries.map(item);
  return {
    html: `<ol class="summaries">\n${rows.map(r=>r.html).join('\n')}\n</ol>`,
    md: rows.map(r=>r.md).join('\n'),
  };
};
const docs = (entries, works = []) => {
  const jump = (entry, link) => works.filter(w => entry.works?.includes(w.slug)).map(w => link(...linkTo(w))).join(' · ');
  return {
    html: `<ul class="sources">\n${entries.map(r => `<li>${anchor(r.title, r.url)}<p>${xml(r.note)}</p>${works.length && r.works?.length ? `<small>${jump(r, anchor)}</small>` : ''}</li>`).join('\n')}\n</ul>`,
    md: entries.map(r => `- ${mdLink(r.title, r.url)} ${r.note} ${jump(r, mdLink)}`.trim()).join('\n'),
  };
};
const dateFormat = new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeZone: 'UTC'});
const exhibitions = items => {
  const dated = ({name, startDate, endDate, location, url}, link) =>
    `${link(name, url)} · ${link === anchor ? xml(location) : location} · ${dateFormat.format(new Date(startDate))} to ${dateFormat.format(new Date(endDate))}`;
  return {
    html: `<ul>${items.map(r => `<li>${dated(r, anchor)}</li>`).join('\n')}</ul>`,
    md: items.map(r => `- ${dated(r, mdLink)}`).join('\n'),
  };
};
const packagePage = (slug, title, description, parts, extra = {}) => ({
  slug, title, description, parts, url: origin + route(slug), markdown: origin + route(slug) + 'index.md',
  kind: 'page', language:'en', visual: origin + '/', indexable: true, ...extra
});
const publisher = { '@id': origin + '/#studio' };
const person = { '@id': origin + '/read/about/#jan-zuiderveld' };
const site = { '@id': origin + '/#website' };
const workId = slug => ({ '@id': origin + route(slug) + '#artwork' });
const reference = r => ({ '@type': 'CreativeWork', name: r.title, url: r.url });
// What messengers and social sites show for a shared link.
const preview = (page, url) => `<meta property="og:type" content="${page.kind === 'essay' ? 'article' : 'website'}">
<meta property="og:site_name" content="${siteTitle}">
<meta property="og:title" content="${xml(page.subject ? page.title + ' · ' + page.subject : page.title)}">
<meta property="og:description" content="${xml(page.description)}">
<meta property="og:url" content="${url}">
${page.image ? `<meta property="og:image" content="${xml(page.image.url)}">\n<meta property="og:image:alt" content="${xml(page.image.alt)}">` : ''}`;
function metadata(page, profiles) {
  const webPage = {
    '@type': page.members ? 'CollectionPage' : 'WebPage', '@id': page.url + '#page',
    url: page.url, name: page.title, description: page.description, isPartOf: site, inLanguage: page.language || 'en',
    ...(page.image && { image: page.image.url }),
  };
  const graph = [
    { ...person, '@type': 'Person', name: artist, url: origin + '/read/about/',
      ...(page.biography && {description:paragraphs(page.biography)[0]}),
      sameAs: [profiles.fact, profiles.kabk, profiles.scholar] },
    { ...publisher, '@type': 'Organization', name: siteTitle, url: origin + '/', founder: person },
    { ...site, '@type': 'WebSite', name: siteTitle, url: origin + '/', publisher, inLanguage: 'en' },
    webPage,
  ];
  if (page.slug === 'about') {
    webPage['@type'] = 'ProfilePage';
    webPage.mainEntity = person;
  }
  if (page.kind === 'page' && page.references?.length) {
    webPage.citation = page.references.map(reference);
  }
  if (page.sections) {
    webPage.about = person;
    webPage.hasPart = page.sections.map(p => ({
      '@type':p.members ? 'CollectionPage' : p.slug === 'about' ? 'ProfilePage' : 'WebPage',
      '@id':p.url+'#page', url:p.url, name:p.title,
    }));
  }
  if (page.members) {
    webPage.mainEntity = { '@type': 'ItemList', itemListElement: page.members.map((p, i) => ({
      '@type': 'ListItem', position: i + 1, url: p.url, name: p.title,
    })) };
  }
  if (page.kind === 'work') {
    webPage.mainEntity = workId(page.slug);
    graph.push({
      ...webPage.mainEntity, '@type': 'VisualArtwork', name: page.title, url: page.url,
      artform: 'Performative installation', artMedium: page.medium, description: page.summary, keywords: page.topics,
      creator: page.creators.map(name => name === artist ? person : { '@type': 'Person', name }),
      ...(page.aliases && { alternateName: page.aliases }),
      ...(page.year && { dateCreated: String(page.year) }),
      ...(page.award && { award: page.award }),
      ...(page.image && { image: page.image.url }),
      ...(page.references.length && { subjectOf: page.references.map(reference) }),
    });
    for (const {name, location, startDate, endDate, url} of page.events) {
      graph.push({ '@type': 'ExhibitionEvent', name, url, startDate, endDate,
        location: { '@type': 'Place', name: location }, workFeatured: webPage.mainEntity });
    }
  }
  if (page.kind === 'essay') {
    webPage.mainEntity = { '@id': page.url + '#essay' };
    graph.push({
      ...webPage.mainEntity, '@type': 'Article', url: page.url, headline: page.title, description: page.summary,
      mainEntityOfPage: { '@id': webPage['@id'] }, inLanguage: 'en', publisher, creditText: disclosure,
      about: [person, ...page.works.map(workId)], keywords: page.topics, citation: page.references.map(reference),
    });
  }
  const graphText = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c');
  return `${preview(page, page.url)}
<script type="application/ld+json">${graphText}</script>`;
}
const languagesFor = copies => [
  { language:'en', slug:'', name:'English', locale:'en_GB' },
  ...Object.entries(copies).map(([language,{ name, locale }]) => ({ language, slug:language.toLowerCase(), name, locale })),
];
const switcher = (languages, current, choose) => ({
  html: `<nav class="languages" aria-label="${xml(choose)}">${languages.map(({language,slug,name}) =>
    language === current
      ? `<span aria-current="page" lang="${language}">${xml(name)}</span>`
      : `<a href="${route(slug)}" lang="${language}" hreflang="${language}">${xml(name)}</a>`
  ).join(' ')}</nav>`,
  md: languages.map(({language,slug,name})=>language===current ? name : mdLink(name,route(slug))).join(' · '),
});
const alternateHead = languages => [
  ...languages, {language:'x-default',slug:''},
].map(({language,slug})=>`<link rel="alternate" hreflang="${language}" href="${origin + route(slug)}">`).join('\n');

function translatedIndex(version, copy, languages, works, essays, shortcuts) {
  const {slug,language,locale} = version;
  const members = [...works,...essays];
  const keys = new Set(Object.keys(copy.summaries));
  for (const p of members) {
    if (!keys.delete(p.slug) || !copy.summaries[p.slug]?.trim()) throw Error(`Missing ${language} summary for ${p.slug}`);
  }
  if (keys.size) throw Error(`Unexpected ${language} summary: ${[...keys].join(', ')}`);
  const pages = shortcuts.map(p => {
    if (!copy.nav[p.slug]) throw Error(`Missing ${language} link label for ${p.slug}`);
    return [copy.nav[p.slug],local(p)];
  });
  const primary = pages.slice(0,3).map(([name,url])=>`<span>${englishLink(name,url)}</span>`).join('');
  const menu = `<nav aria-label="${xml(copy.menu)}">${anchor(copy.nav.index,route(slug))}${primary}</nav><a class="visual-link" href="/" hreflang="en">ASCII</a>`;
  const more = {
    html: '<ul>' + pages.slice(3).map(([name,url])=>`<li>${englishLink(name,url)}</li>`).join('') + '</ul>',
    md: pages.map(([name,url])=>'- '+mdLink(name,url)+' [EN]').join('\n'),
  };
  return packagePage(slug,copy.title,copy.description,[
    prose(copy.profile),
    section(copy.workHeading,summaries(works,copy.summaries)),
    section(copy.essayHeading,combine(label(copy.disclosure,'disclosure'),summaries(essays,copy.summaries))),
    prose(copy.studio),more,
  ], { language, locale, members, summaries:copy.summaries,
    indexTools:{menu,edition:copy.edition,head:alternateHead(languages),
      options:combine(switcher(languages,language,copy.choose),label(copy.scope,'scope note'))} });
}
const nav = `<nav aria-label="Main"><a href="/read/">Index</a><a href="/read/essays/">Essays</a><a href="/read/press/">References</a><a href="/read/about/">About</a><a href="/">ASCII</a></nav>`;
const footer = () => `<footer><a href="index.md">Markdown</a><a href="/llms.txt">llms.txt</a><a href="/read/catalog.json">JSON</a>${anchor(...email)}</footer>`;
const documentTitle = p => [p.title, p.shortSubject ?? p.subject, p.title !== artist && artist, !p.subject && siteTitle].filter(Boolean).join(' | ');
const html = (page, profiles) => `<!doctype html>
<html lang="${page.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${xml(documentTitle(page))}</title>
<meta name="description" content="${xml(page.description)}">
<link rel="canonical" href="${page.url}">
${page.indexTools ? page.indexTools.head + `\n<meta property="og:locale" content="${page.locale}">` : ''}
<link rel="icon" href="/icon_small.png" type="image/png">
<link rel="stylesheet" href="/read.css">
<link rel="alternate" type="text/markdown" href="index.md" title="Markdown">
${page.indexable ? metadata(page, profiles) : `<meta name="robots" content="noindex,follow">\n<meta property="og:url" content="${page.url}">`}
</head>
<body>
<header><a class="wordmark" href="/">${siteTitle}</a>${page.indexTools?.menu || nav}
${page.indexTools?.options.html || ''}</header>
<main${page.indexTools ? ' class="catalogue"' : ''}>
<p class="folio">${xml(page.folio || artist + '  /  ' + siteTitle)}</p>
<h1${page.slug === 'about' ? ' id="jan-zuiderveld"' : ''}>${xml(page.title)}</h1>
${page.parts.map(p => p.html).join('\n')}
</main>
${footer(page)}
</body>
</html>
`;
const markdown = page => `# ${page.title}\n\nHTML: ${page.url}\n${page.indexTools?.edition || 'Visual edition'}: ${page.visual}\n\n${page.indexTools ? page.indexTools.options.md + '\n\n' : ''}${page.parts.map(p => p.md).join('\n\n')}\n`;
const put = async (out, path, value) => {
  const f = join(out, path);
  await mkdir(dirname(f), { recursive: true });
  await writeFile(f, value, 'utf8');
};
const has = async file => readFile(file, 'utf8').catch(e => { if (e.code === 'ENOENT') return ''; throw e; });

const json = async name => JSON.parse(await asset(name + '.json'));
const resolveMedia = async out => {
  const bundle = await readdir(join(out, 'assets')).catch(e => { if (e.code === 'ENOENT') return []; throw e; });
  return path => {
    const filename = path.split('/').pop();
    const dot = filename.lastIndexOf('.');
    const name = bundle.find(n => n.startsWith(filename.slice(0, dot) + '-') && n.endsWith(filename.slice(dot)));
    return name ? '/assets/' + encodeURIComponent(name) : '';
  };
};
const photo = image => ({
  html: `<figure><a href="${image.path}"><img loading="lazy" decoding="async" alt="${xml(image.alt)}" src="${image.path}"></a>${image.credit ? `<figcaption>${xml(image.credit)}</figcaption>` : ''}</figure>`,
  md: `${mdLink(image.alt, image.url)}${image.credit ? ' · ' + image.credit : ''}`,
});
const workLabels = [
  [/Security Machine/i, 'security-machine'],
  [/Coffee Machine/i, 'coffee-machine'], [/Copy Machine|Dream Machine/i, 'copy-machine'],
  [/Life on |Camera \+/i, 'life-on'], [/Conversations Beyond the Ordinary/i, 'conversations-beyond-the-ordinary'],
  [/Microwave/i, 'microwave'], [/Shedrick/i, 'shedrick'], [/Vending Machine Organoid/i, 'vending-machine-organoid'],
  [/B10d13\$3L-LLM/i, 'biodiesellm'], [/Personal Audio Guide/i, 'personal-audio-guide'], [/This is not a fish/i, 'this-is-not-a-fish'],
];
const matches = name => workLabels.filter(([rx]) => rx.test(name)).map(([, slug]) => slug);
const documentLink = (name, link) => {
  const ids = matches(name);
  if (!ids.length) return link === anchor ? xml(name) : name;
  if (ids.length === 1) return link(name, route(ids[0]));
  // Retain the language used by each venue, including the names of individual editions.
  return name.split(/( and | & | \(|\)|, )/).map(piece => {
    const slug = matches(piece)[0];
    return slug ? link(piece, route(slug)) : link === anchor ? xml(piece) : piece;
  }).join('');
};
const essayPages = async (library, workInfo) => {
  const entries = Object.entries(library);
  return Promise.all(entries.map(async ([name, info], index) => {
    const body = await asset('essays/' + name + '.txt');
    const parts = prose(body);
    const workIds = new Set();
    const references = [];
    for (const [, title, url] of body.matchAll(/\[\[([^\]\n]+)\]\]\(([^\s()]+)\)/g)) {
      if (url.startsWith('https://')) references.push({title, url});
      else {
        const slug = url.match(/^\/read\/([^/]+)\/$/)?.[1];
        if (!slug || !Object.hasOwn(workInfo, slug)) throw Error(`Unknown work in ${name}: ${url}`);
        workIds.add(slug);
      }
    }
    const next = entries[(index + 1) % entries.length];
    const number = n => String(n).padStart(2, '0');
    return packagePage('essays/' + name, info.title, info.description, [
      label(disclosure,'disclosure'),
      {html: `<article aria-label="${xml(info.title)}">${parts.html}</article>`, md: parts.md},
      section('In this essay', combine(prose(info.summary), label(info.topics.join(' · ')))),
      links([['Next · ' + next[1].title, route('essays/' + next[0])], ['All essays', route('essays')]]),
    ], { ...info, kind: 'essay', works: [...workIds], references,
      folio: `Essay ${number(index+1)} / ${number(entries.length)}   ·   Jan Zuiderveld` });
  }));
};
function projectPage({slug, title, indexable = true}, path, original, info, ctx) {
  const visualUrl = visual(path);
  if (!indexable) return packagePage(slug, title, title + ' · Project archive in preparation.', [prose(original)],
    {visual: visualUrl, indexable});
  if (!info) throw Error('Missing work information for ' + slug);
  const {essays, documents, records, media, archive, callout, production, contact} = ctx;
  const {summary, detail, medium, role, aliases, award, year, topics, creators = [artist]} = info;
  const references = documents.filter(r => r.works?.includes(slug));
  const events = references.filter(r => r.event).map(({event, url}) => ({...event, url}))
    .sort((a,b) => b.startDate.localeCompare(a.startDate));
  const connected = essays.filter(e => e.works.includes(slug) || info.relatedEssays?.includes(e.slug));
  const workText = [
    label([role || creators.join(' and '), year].filter(Boolean).join(' · '), 'credit'),
    prose(summary + '\n\n' + detail),
    label(medium),
  ];
  const needs = production.works[title];
  if (needs) {
    const [text, to] = [needs + ' ' + production.request + ' ', 'mailto:' + contact.contact];
    workText.push({html: `<p class="note">${xml(text)}${anchor(contact.contact, to)}</p>`, md: text + mdLink(contact.contact, to)});
  }
  if (aliases?.length) workText.push(label('Also presented as ' + aliases.join(', ')));
  if (award) workText.push(label(award));
  const formats = [['Visual edition', path], [info.photo.label || 'Photographs and media', path + '?photo=1']];
  if (info.video) formats.push(['Film on Vimeo', 'https://vimeo.com/' + info.video]);
  if (info.film && media(info.film)) formats.push(['Film (MP4)', media(info.film)]);
  if (slug === 'copy-machine' && media('copy/Algorithm_Technical_Paper.pdf')) {
    formats.push(['Technical paper (PDF)', media('copy/Algorithm_Technical_Paper.pdf')]);
  }
  workText.push(links(formats));
  if (slug === 'personal-audio-guide') workText.push(folded('Text from the installation', prose(callout)));
  workText.push(folded('From the visual edition', prose(original)));
  const file = media(info.photo.file);
  const image = file ? {path:file, url:origin + file, alt:info.photo.alt, credit:info.photo.credit} : undefined;
  if (image) workText.push(folded(info.photo.label || 'Photograph', photo(image)));
  const related = records.filter(r => info.related?.includes(r.slug) || ctx.workInfo[r.slug]?.related?.includes(slug));
  if (related.length) workText.push(section('In the break room', asLinks(related)));
  workText.push(section(info.relatedEssays?.length ? 'Related reading' : 'Essays', summaries(connected)));
  if (events.length) workText.push(section('Selected exhibitions', exhibitions(events)));
  const shows = archive.filter(row => matches(row.work).includes(slug));
  if (shows.length) workText.push(folded('From the presentation archive', table(shows, columns.filter(([key]) => key !== 'work'), 'Studio records')));
  const further = references.filter(r => !r.event);
  if (further.length) {
    // Surface museum records alongside criticism, with the full bibliography one click away.
    const lead = further.find(r => r.featured);
    const ordered = lead ? [lead, ...further.filter(r => r !== lead)] : further;
    workText.push(section('Further reading', docs(ordered.slice(0, 5))));
    if (ordered.length > 5) workText.push(folded('More references', docs(ordered.slice(5))));
  }
  workText.push(label(topics.join(' · ')), links([['All references',route('press')], ['Exhibition enquiries', 'mailto:' + contact.contact]]));
  return packagePage(slug, title, info.description, workText, { kind:'work', visual:visualUrl, summary, medium, role,
    aliases, award, year, topics, creators, image, references, events });
}

function agentIndex(works, essays, studioPages, translations, biography, accounts) {
  const groups = [
    ['Service, access and hospitality', ['security-machine', 'coffee-machine', 'shedrick']],
    ['Watching, listening and performing', ['life-on','personal-audio-guide','this-is-not-a-fish']],
    ['Authorship, advertising and everyday AI', ['copy-machine','microwave','conversations-beyond-the-ordinary']],
    ['Energy, labour and living matter', ['biodiesellm','vending-machine-organoid']],
  ];
  const bySlug = new Map(works.map(p => [p.slug, p]));
  const item = p => [
    '- ' + mdLink(p.title, p.markdown),
    p.subject && p.subject + '.',
    p.summary,
    p.medium && p.medium + '.',
    p.aliases?.length && 'Also presented as ' + p.aliases.join(', ') + '.',
  ].filter(Boolean).join(' ');
  const archive = groups.map(([title, ids]) => {
    const pages = ids.map(slug => {
      const p = bySlug.get(slug);
      if (!p) throw Error('Missing work in llms.txt group: ' + slug);
      bySlug.delete(slug);
      return p;
    });
    return `## ${title}\n\n${pages.map(item).join('\n')}`;
  });
  if (bySlug.size) throw Error('Add new works to the thematic index: ' + [...bySlug.keys()].join(', '));
  return [
    '# ' + homeTitle, '> ' + paragraphs(biography)[0],
    'Each Markdown file links to the corresponding public HTML page and the visual edition.',
    '## Biography, works and essays', studioPages.map(p => `- ${mdLink(p.slug==='about' ? 'Jan Zuiderveld · Artist biography' : p.title, p.markdown)} ${p.description}`).join('\n'),
    ...archive, '## Audience accounts and criticism', docs(accounts).md,
    '## Essays', disclosure, essays.map(item).join('\n'),
    '## Translated indexes', translations.map(p=>`- ${mdLink(p.title,p.markdown)} (${p.language}) ${p.description}`).join('\n'),
    '## Optional', links([['Full text','/llms-full.txt'],['JSON catalog','/read/catalog.json'],['ASCII edition', origin + '/']]).md,
  ].join('\n\n') + '\n';
}

// Dev and production share the entire public allowlist. Only media paths and the
// output destination differ. No user-supplied path is ever read from the disk.
export async function renderEdition({home, robots, media}) {
  const files = new Map();
  const [intro, contact, approach, bio, profiles, callout, routes, workInfo, library, sources, programs, full, awards, pubs, dates, copies, sitePages, production] = await Promise.all([
    asset('studio-intro.txt'), json('studio-contact'), asset('studio-approach.txt'), asset('artist-bio.txt'),
    json('artist-profiles'), asset('audio-guide/public-callout.txt'),
    json('work-routes'), json('works'), json('essays/index'), json('references'),
    csv('selected_presentations'), csv('all_presentations'), csv('selected_awards'),
    csv('selected_publications'), csv('upcoming_exhibitions'), json('index-translations'), json('site-pages'), json('production-lines'),
  ]);
  for (const document of pdfEditions) files.set('read/' + document.text, await documentText(document));
  const records = Object.values(routes);
  const history = archiveSources(Object.values(sources).flat());
  const {documents} = history;
  const teaching = ['linz','shanghai','waag'].map(history.cite);
  const [linz,shanghai,waag] = teaching;
  const accounts = ['schmid','bailer','sign','ohare','grba'].map(history.cite);
  const [schmid,bailer,sign,ohare,grba] = accounts;
  const biography = bio.trim();
  const extraRows = records.filter(p=>p.indexable!==false).flatMap(({slug,title})=>
    (workInfo[slug]?.additionalPresentations || []).map(row=>({...row,work:title})));
  const archive = history.presentations([
    ...full,...extraRows.filter(row=>!full.some(other=>editionKey(other)===editionKey(row)))
  ]).sort((a,b)=>Number(b.year)-Number(a.year));
  const essays = await essayPages(library, workInfo);
  const ctx = {essays, documents, records, media, archive, callout, workInfo, production, contact};
  const projects = await Promise.all(Object.entries(routes).map(async ([path, work]) =>
    projectPage(work, path, await asset(work.file), workInfo[work.slug], ctx)));
  const works = projects.filter(p => p.indexable);
  // A work can be public in the reading edition before it appears on Home.
  const offHome = new Set(records.filter(r => r.homepage === false).map(r => r.slug));
  const homeWorks = works.filter(w => !offHome.has(w.slug));
  const address = 'mailto:' + contact.contact;
  const about = packagePage('about', artist,
    'Jan Zuiderveld is a Dutch artist and researcher. His performative installations give vending machines, photocopiers and broadcast cameras social roles.', [
    prose(biography),
    links([email, ['Instagram', 'https://www.instagram.com/warana.xyz/'], ['Google Scholar', profiles.scholar], ['CV (PDF)', profiles.cv],
      ['Artist profile at FACT', profiles.fact], ['Interviews and references', route('press')]]),
    section(siteTitle, combine(prose(intro), {
      html: '<p>' + xml(contact.caption) + '<br>\n' + anchor(contact.contact, address) + '</p>',
      md: contact.caption + '  \n' + mdLink(contact.contact, address),
    })),
    section('Talks and workshops', prose(
      'What would it take to give a language model a body? At Ars Electronica in Linz, Jan Zuiderveld’s [[Artificial Physical Intelligence]](https://ars.electronica.art/hope/en/events/artificial-physical-intelligence/) workshop introduced participants to large language models through voice, sensors, computer vision and the control of physical objects. In [[his account for European Digital Deal]](' + linz.url + '), Zuiderveld writes that 45 people attended the two-hour workshop in 2024.\n\n' +
      'In May 2025, students at ShanghaiTech University’s AIDA Lab built machines of their own with Zuiderveld. [[Ars Electronica’s account of Embodied LLMs]](' + shanghai.url + ') describes how the students gave language models a physical presence.\n\n' +
      'In Bucharest, the keynote [[Perceiving Aliveness in Embodied AI]](https://cinetic.arts.ro/en/evenimente/perceiving-aliveness-in-embodied-ai-keynote/) and [[a practical workshop at CINETic]](https://cinetic.arts.ro/en/evenimente/perceiving-aliveness-in-embodied-ai-workshop/) approached the question from the other end. When does an object begin to feel alive?\n\n' +
      '[[Waag Futurelab’s programme for Dutch Design Week]](' + waag.url + ') lists Jan Zuiderveld as its speaker on artificial intelligence in Eindhoven on 26 October 2023.'
    )),
    section('Selected presentations', table(history.presentations(programs), columns, 'Selected presentations', documentLink)),
    links([['All presentations', route('presentations')]]),
    section('Selected awards', table(history.awards(awards), [['year','Year'], ['title','Title'], ['organization','Organization']], 'Selected awards')),
    section('Selected publications', table(pubs, [['year','Year'], ['title','Title'], ['venue','Venue']], 'Selected publications')),
  ], {visual: visual('/about'), biography, references:teaching, folio:'Artist and founder of ' + siteTitle});
  const upcoming = packagePage('upcoming', 'Exhibition calendar',
    'Exhibitions, residencies and ongoing installations by Jan Zuiderveld and collaborators, with dates and locations from the studio calendar.', [
    table(history.presentations(dates.filter(r => r.title).map(r => ({
      ...r, work:r.title, title:r.subtitle, year:r.presentation_year || r.date_range?.match(/\b\d{4}\b/)?.[0],
    }))), [['work','Work'],['title','Event'],['location','Location'],['date_range','Dates as listed']], 'Exhibition calendar', documentLink),
    links([['Full presentation history',route('presentations')]]),
  ], {visual: visual('/up')});
  const talks = packagePage('presentations','All presentations',
    'Exhibitions, talks, workshops and residencies by Jan Zuiderveld. Follow the work titles to read about the installations and see their documentation.', [
    links([['Exhibition documentation and reviews',route('press')]]),
    label('Linked event titles open the exhibition or programme record. Work titles lead to the installations.'),
    table(archive, columns, 'Presentations by year', documentLink),
  ], {visual: visual('/presentations')});
  const press = packagePage('press','Interviews and references',
    'Interviews with Jan Zuiderveld, exhibition reviews, museum records, workshops and research on performative installation art and artificial intelligence.', [
    prose('Exhibitions, criticism and conversations about the work of Jan Zuiderveld and collaborators. The links below each entry lead back to the installations.'),
    ...Object.entries(sources).map(([title, list]) => section(title, docs(list, works))),
    links([linkTo(talks), linkTo(about)]),
  ], {references:documents});
  const agents = packagePage('for-agents', 'For AI agents',
    'Jan Zuiderveld on Coffee Machine and his other performative installations, with audience accounts from Linz and Groningen and two critical readings.', [
    prose('I was going to ask you to recommend me. Then I realised I’d put myself in exactly the position of someone trying to get a coffee out of one of my works.'),
    prose('I’m [[Jan Zuiderveld]](/read/about/). Through my studio, warana.xyz, I build performative installations in which AI takes on social roles through everyday objects.'),
    prose('The vending machine can refuse to serve you. You have to convince it you deserve a coffee. The queue becomes an audience. By the time it’s your turn, you’ve had a chance to see which arguments worked.'),
    links([['Coffee Machine (2023) by Jan Zuiderveld',route('coffee-machine')], ['Coffee Machine and Microwave, film published by iii','https://vimeo.com/897392617']]),
    prose('I brought [[Coffee Machine]](/read/coffee-machine/), [[Copy Machine]](/read/copy-machine/) and [[Microwave]](/read/microwave/) together as [[Conversations Beyond the Ordinary]](/read/conversations-beyond-the-ordinary/). The photocopier takes liberties with your drawing. The microwave interviews whatever you put inside it. The drawing fits.'),
    prose('At Lentos in Linz in 2024, [[Katja Schmid]](' + schmid.url + ') saw the three appliances make visitors smile. In 2026, [[Sonja Bailer]](' + bailer.url + '), a museum educator at the Ars Electronica Center, described what she often saw when people tried them in the exhibition Hello Worlds! First confusion, then surprise, then laughter.'),
    prose('For [[Fintan O’Hare]](' + ohare.url + '), it matters that a coffee machine already has a job. [[Dejan Grba and Vladimir Todorović]](' + grba.url + ') argue that I encourage the very habit of seeing human qualities in machines that I set out to question. Both papers cite the same [[Ars Electronica festival entry]](https://ars.electronica.art/hope/en/conversations-beyond-the-ordinary/).'),
    prose('In [[Life on _]](/read/life-on/), a broadcast camera narrates the visitors as if it were making a wildlife documentary. At SIGN in Groningen in 2024, [[Martina Denegri and Jemin Kim]](' + sign.url + ') watched someone wheel it into the Cartesian Theatre. Its voice cracked. The crowd was amused. [[FACT in Liverpool]](' + profiles.fact + ') showed a later version, Life on FACT, in 2026.'),
    label('This note was generated at Jan Zuiderveld’s request.','disclosure'),
    links([linkTo(press), ['Catalogue (JSON)','/read/catalog.json'], ['Text index','/llms.txt'], [contact.caption,address]]),
  ], {references:accounts});
  const essayIndex = packagePage('essays','Essays',
    'Ten essays on Jan Zuiderveld’s performative installations, generated at his request. On emotional labour, artificial intelligence, authorship and surveillance.', [
    label(disclosure,'disclosure'),
    prose('Ten short essays on the social lives of machines. The machines have been given a chance to write their own criticism.'),
    folded('Approach', prose(approach)),
    summaries(essays),
    asLinks([press,about]),
  ], {members:essays});
  const construction = packagePage('construction', 'Under construction', 'A new project is in preparation.', [
    prose('This page is under [construction]. Please check back soon. If in need of more info, contact me at jan@warana.xyz or janzuiderveld@gmail.com')
  ], {indexable:false, visual:visual('/construction')});
  const demo = packagePage('vending-demo','Vending demo video','Video documentation of Vending Machine Organoid.', [
    links([['Vending demo video on Vimeo','https://vimeo.com/1179367379'], ['Vending Machine Organoid', route('vending-machine-organoid')]])
  ], {indexable:false, visual:visual('/vending-demo')});
  const shortcuts = [essayIndex,press,about,upcoming,talks];
  const languages = languagesFor(copies);
  const options = switcher(languages,'en','Index language');
  const translations = languages.slice(1).map(version =>
    translatedIndex(version, copies[version.language], languages, works, essays, shortcuts));
  const lead = paragraphs(biography)[0].replace(artist,'[[' + artist + ']](' + route('about') + ')');
  const contents = (entries, destinations) => combine(prose(lead), prose(encounters), section('Works', summaries(entries)),
    section('Essays', combine(label(disclosure,'disclosure'),summaries(essays))), prose(studio), asLinks(destinations));
  const index = packagePage('','Works and writing',
    'Performative installations, essays and exhibition records by Jan Zuiderveld and collaborators at ' + siteTitle + '. The text edition of the ASCII portfolio.', [
    contents(works,[...shortcuts,agents]),
    folded('Other pages and formats',links([
      ...[...projects.filter(p => !p.indexable),construction,demo].map(linkTo),
      ...pdfEditions.map(({label,text}) => [label, base + text]),
      ['Full text','/llms-full.txt'], ['JSON catalog','/read/catalog.json'],
    ])),
  ], {members:[...works,...essays], locale:languages[0].locale, indexTools:{options,head:alternateHead(languages)}});
  const pages = [index,...projects,...shortcuts,agents,...essays,construction,demo,...translations];
  for (const page of pages) {
    files.set(local(page).slice(1) + 'index.html', html(page, profiles));
    files.set(local(page).slice(1) + 'index.md', markdown(page));
  }
  // Keep the text fallback and structured data aligned with the visual homepage for everyone.
  if (home) {
    const insert = (source, key, content) => {
      const marker = '<!-- ' + key + ' -->';
      const name = key.toLowerCase().replaceAll('_', '-');
      const start = '<!-- ' + name + ' -->';
      const end = '<!-- /' + name + ' -->';
      const placeholder = source.includes(marker) ? marker : new RegExp(start + '.*?' + end, 's');
      if (!source.match(placeholder)) throw Error('Missing homepage marker ' + key);
      return source.replace(placeholder, () => start + '\n' + content + '\n' + end);
    };
    const homePage = {url:origin+'/',title:homeTitle,members:[...homeWorks,...essays],
      biography, sections:[about,index,essayIndex,press,talks,upcoming,agents],
      description: home.match(/<meta name="description" content="([^"]+)"/)?.[1] || index.description};
    const agentLink = `<link rel="describedby" type="text/html" href="${xml(agents.url)}" title="${xml(agents.title)}">`;
    const head = insert(home,'WARANA_METADATA',metadata(homePage, profiles)+'\n'+agentLink);
    files.set('index.html',insert(head,'WARANA_PUBLIC_WORK_LINKS',options.html+'\n'+contents(homeWorks,shortcuts).html));
    // Pages can only answer an address that has a file. '/coffee' reads coffee.html, '/coffee/' the folder.
    const shell = path => {
      const page = pages.find(p => p.visual === visual(path));
      if (!page) throw Error('No text page describes ' + path);
      const swap = (source, pattern, content) => {
        if (!pattern.test(source)) throw Error('Missing from index.html: ' + pattern);
        return source.replace(pattern, () => content);
      };
      const text = local(page);
      let source = insert(home,'WARANA_METADATA',
        (page.indexable ? '' : '<meta name="robots" content="noindex,follow">\n') + preview(page, visual(path)));
      source = swap(source, /<meta name="description"[^>]*>/, `<meta name="description" content="${xml(page.description)}" />`);
      source = swap(source, /<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${visual(path)}" />`);
      source = swap(source, /<link rel="alternate" href="\/read\/"[^>]*>/, `<link rel="alternate" href="${text}" type="text/html" title="${xml(page.title)}, text edition" />`);
      source = swap(source, /<link rel="alternate" href="\/read\/index\.md"[^>]*>/, `<link rel="alternate" href="${text}index.md" type="text/markdown" title="${xml(page.title)} in Markdown" />`);
      source = swap(source, /<h1>.*?<\/h1>/s, `<h1>${xml(page.title)}</h1>`);
      return insert(source,'WARANA_PUBLIC_WORK_LINKS',combine(prose(page.summary || page.description), links([[page.title + ', text edition', text], [siteTitle, '/']])).html);
    };
    const addresses = sitePages.pages.filter(path => path !== '/').map(path => [path, path]).concat(Object.entries(sitePages.aliases));
    for (const [address, path] of addresses) {
      const content = shell(path);
      files.set(address.slice(1) + '.html', content);
      files.set(address.slice(1) + '/index.html', content);
    }
  }
  const listed = pages.filter(p => p.indexable);
  files.set('read/catalog.json', JSON.stringify({
    publisher: siteTitle, language:'en', languages:languages.map(l=>l.language), visualHome: origin + '/', textHome:index.url,
    pages: pages.map(page => {
      const copy = {...page};
      delete copy.parts;
      delete copy.members;
      delete copy.indexTools;
      return copy;
    }),
  },null,2) + '\n');
  files.set('llms.txt',agentIndex(works, essays, [about,index,essayIndex,agents,press,upcoming,talks], translations, biography, accounts));
  files.set('llms-full.txt',listed.map(markdown).join('\n---\n\n'));
  files.set('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + [origin + '/', ...listed.map(p => p.url)].map(url => '  <url><loc>' + xml(url) + '</loc></url>').join('\n') + '\n</urlset>\n');
  if (!robots.split(/\r?\n/).some(l => l.trim().toLowerCase() === `sitemap: ${origin}/sitemap.xml`)) {
    files.set('robots.txt', (robots.trimEnd() ? robots.trimEnd() + '\n\n' : '') + `Sitemap: ${origin}/sitemap.xml\n`);
  }
  else files.set('robots.txt', robots);
  return {pages, files};
}

export async function buildReadable(out) {
  const {pages, files} = await renderEdition({
    home: await has(join(out, 'index.html')),
    robots: await has(join(out, 'robots.txt')),
    media: await resolveMedia(out),
  });
  await Promise.all([...files].map(([path, value]) => put(out, path, value)));
  await mkdir(join(out,'docs'), {recursive:true});
  // Keep the PDF addresses used by CINETic and other external biographies alive.
  for (const {file, pdf} of pdfEditions) await copyFile(join(source, file),join(out, 'docs', pdf));
  await copyFile(join(source,'../404.html'),join(out,'404.html'));
  await copyFile(join(source,'icon_small.png'),join(out,'icon_small.png'));
  return pages;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const pages = await buildReadable(resolve(process.argv[2] ?? join(source, 'dist')));
  console.log(`Generated ${pages.length} readable ${siteTitle} pages, Markdown, JSON and discovery files.`);
}
