import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildReadable, parseCsv, renderInline } from './build-readable.mjs';

test('CSV preserves quoted commas, escaped quotes and multiline fields', () => {
  assert.deepEqual(parseCsv('title,venue\r\n"A, B","""C""\nD"\r\n'), [{title: 'A, B', venue: '"C"\nD'}]);
});

test('inline copy preserves links and escapes markup, not scripts', () => {
  assert.equal(renderInline('[[Credit]](https://example.org/a?x=1&y=2) //work// <b>'), '<a href="https://example.org/a?x=1&amp;y=2">Credit</a> <em>work</em> &lt;b&gt;');
  assert.equal(renderInline('[bad](javascript:alert)'), 'bad');
});

test('all editorial routes generate equivalent HTML and source Markdown', async t => {
  const out = await mkdtemp(join(tmpdir(), 'warana-readable-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  await writeFile(join(out, 'robots.txt'), 'User-agent: GPTBot\nDisallow: /\n');
  await writeFile(join(out, 'index.html'), await readFile(new URL('../index.html', import.meta.url), 'utf8'));
  const pages = await buildReadable(out);
  assert.equal(pages.length, 36);
  assert.ok(pages.some(p => p.slug === 'for-agents' && p.indexable));
  assert.ok((await readFile(join(out, 'docs/Jan_Thesis_MMu.pdf'))).subarray(0,5).toString()==='%PDF-');
  assert.ok((await readFile(join(out, 'icon_small.png'))).length>0);
  const read = name => readFile(join(out, name), 'utf8');
  const cv = await readFile(new URL('../src/assets/Jan-Zuiderveld-CV.pdf', import.meta.url));
  assert.deepEqual(await readFile(join(out, 'docs/jzuiderveld_CV.pdf')), cv);
  const cvHref = '/docs/jzuiderveld_CV.pdf?v=' + createHash('sha256').update(cv).digest('hex').slice(0,12);
  assert.ok((await read('read/about/index.html')).includes('href="' + cvHref + '"'), cvHref);
  assert.ok((await read('read/about/index.md')).includes(cvHref), cvHref);
  const lost = await readFile(new URL('../../404.html', import.meta.url),'utf8');
  assert.match(lost, /href="\/"/);
  assert.doesNotMatch(lost, /href="\/read\//);
  assert.match(lost, /name="robots" content="noindex"/);
  assert.doesNotMatch(lost, /\/assets\/index-/);
  const index = await read('read/index.html');
  const sitemap = await read('sitemap.xml');
  const home = await read('index.html');
  // Both downloads are the public PDFs in plain text, with the original page numbers.
  const cvText = await read('read/cv.txt');
  assert.match(cvText,/Through my studio, warana\.xyz, I investigate the emergence of technological animism in everyday life\./);
  assert.match(cvText,/In my performative installations, visitors negotiate with vending machines/);
  assert.match(cvText,/I’m a Dutch artist and researcher working/);
  assert.doesNotMatch(cvText,/Jan Zuiderveld is a Dutch artist|His work contributes to contemporary debates|algorithmic intimacy, posthumanism|surveillance cameras/i);
  assert.match(cvText, /^warana\.xyz, Creative Director  ·  Amsterdam, NL$/m);
  const thesis = await read('read/thesis-2023.txt');
  const sourcePages = text => [...text.matchAll(/^\[PDF page (\d+)\]$/gm)].map(m=>Number(m[1]));
  assert.deepEqual(sourcePages(cvText), [1, 2]);
  assert.deepEqual(sourcePages(thesis), Array.from({length:68}, (_,i)=>i+1).filter(p=>![2,4,6,10,18,24,28,32,36,38,40].includes(p)));
  for (const [file, text, pdf] of [['cv',cvText,cvHref],['thesis-2023',thesis,'/docs/Jan_Thesis_MMu.pdf']]) {
    assert.ok(text.includes('https://warana.xyz'+pdf));
    assert.match(text,/Jan Zuiderveld/);
    assert.doesNotMatch(text,/\f|\uFFFD|\u00ad|[\ufb00-\ufb06]/);
    assert.ok(index.includes('href="/read/'+file+'.txt"'));
    assert.ok(!home.includes('/read/'+file+'.txt'));
    assert.ok(!sitemap.includes('/read/'+file+'.txt'));
  }
  for(const name of ['broadcast cameras','Head of Machine Learning','Beyond Divergent Creativity','iii Research Residency Award','Security Machine','Guest Lecture for Networked Materiality','Dutch Design Week for Waag Futurelab']) assert.ok(cvText.includes(name), name);
  for(const phrase of ['Unraveling Artificial Creativity','May 26, 2023','Through the adoption of Margaret Boden’s interdisciplinary approach','The technical foundations of LLMs are discussed in detail in Chapter 3.','7 Epilogue','Bibliography','A.5 Evaluation of GPT-4 Generations for Task Prompts','Symbiotic Climate Engineering','from mitigation to active restoration. Score: 8/10']) assert.ok(thesis.includes(phrase), phrase);
  assert.ok(thesis.trim().split(/\s+/).length > 19000);
  assert.deepEqual(await readFile(join(out,'docs/Jan_Thesis_MMu.pdf')),await readFile(new URL('../../docs/Jan_Thesis_MMu.pdf',import.meta.url)));
  const fallback = home.match(/<main id="site-text-index">([\s\S]+?)<\/main>/)?.[1];
  assert.ok(fallback?.includes('artistic studio and evolving host organism'));
  assert.ok(fallback?.includes('<a href="/read/about/">Jan Zuiderveld</a>'));
  assert.ok(!home.includes('<noscript>'));
  assert.ok(!home.includes('WARANA_PUBLIC_WORK_LINKS'));
  assert.match(home, /href="https:\/\/warana\.xyz\/"\s*\/?>/);
  const inventory = JSON.parse(await read('read/catalog.json'));
  for (const { slug, url, markdown, indexable, title } of inventory.pages) {
    const prefix = slug ? `read/${slug}/` : 'read/';
    const html = await read(prefix + 'index.html');
    assert.ok(html.includes(`rel="canonical" href="${url}"`));
    assert.ok(html.includes('href="index.md"'));
    assert.ok(!/<script(?! type="application\/ld\+json")/i.test(html));
    assert.ok((await read(prefix + 'index.md')).startsWith('# ' + title));
    assert.ok(markdown.endsWith(prefix + 'index.md'));
    assert.equal(sitemap.includes(url + '</loc>'), indexable);
    assert.ok(html.includes(`property="og:url" content="${url}"`));
    if (slug === 'for-agents') {
      assert.ok(home.split('</head>')[0].includes(`rel="describedby" type="text/html" href="${url}"`));
      assert.ok(!fallback.includes(prefix));
    } else if (slug && indexable) assert.ok(fallback.includes(`href="/${prefix}"`), `Homepage lacks ${prefix}`);
    if (slug && !indexable) assert.ok(!fallback.includes(`href="/${prefix}"`));
    if (slug) assert.ok(index.includes(`href="/${prefix}"`));
  }
  assert.match(await read('read/coffee-machine/index.html'), /You thanked it. You meant it./);
  assert.match(await read('read/biodiesellm/index.md'), /Initiated by Gökay Atabek/);
  assert.match(await read('read/vending-machine-organoid/index.html'), /Xinyi Zhang/);
  assert.match(await read('read/about/index.html'), /Selected publications/);
  assert.match(await read('llms-full.txt'), /November|You thanked it/);
  assert.match(await read('robots.txt'), /^User-agent: GPTBot\nDisallow: \/\n\nSitemap:/);
  assert.ok(!JSON.stringify(inventory).includes('old_text'));
  const listed = inventory.pages.filter(p => p.indexable);
  const articles = listed.filter(p => p.kind === 'essay');
  const works = listed.filter(p => p.kind === 'work');
  assert.equal(articles.length, 10);
  assert.equal(works.length, 11);
  assert.equal(new Set(listed.map(p => p.description)).size, listed.length);
  const llms = await read('llms.txt');
  const full = await read('llms-full.txt');
  assert.ok(!full.includes('placeholder page'));
  assert.ok(!llms.includes('Under construction'));
  assert.equal(home.match(/<title>(.+?)<\/title>/)[1].normalize('NFD').replace(/\p{M}/gu,''),'warana.xyz');
  assert.match(home, /property="og:title" content="Jan Zuiderveld · warana\.xyz"/);
  assert.match(home, /property="og:description" content="Performative installations by Jan Zuiderveld\."/);
  assert.match(lost, /Return to warana\.xyz/);
  assert.match(home, /rel="author" href="\/read\/about\/"/);
  assert.match(home, /rel="alternate" href="\/read\/"/);
  assert.match(home, /rel="alternate" href="\/llms.txt"/);
  assert.match(llms.slice(0,1200),/\/read\/essays\/index.md/);
  assert.match(llms.slice(0,900),/\/read\/about\/index.md/);
  assert.match(llms.slice(0,500),/technological animism in everyday life/);
  assert.match(await read('read/presentations/index.md'), /Ai or Nay\? Artificial vs. Intelligent/);
  assert.match(await read('read/presentations/index.md'), /Waking Life/);
  assert.match(await read('read/upcoming/index.md'), /Conversations Beyond the Ordinary/);
  assert.match(await read('read/shedrick/index.md'), /Crato \(PT\)/);
  assert.match(await read('read/coffee-machine/index.md'), /The queue becomes an audience/);
  assert.match(await read('read/coffee-machine/index.md'), /emotional labour/);
  assert.doesNotMatch(await read('read/coffee-machine/index.md'),/An interactive AI installation/);
  assert.match(await read('read/press/index.html'), /Art in Liverpool/);
  assert.match(await read('read/press/index.html'), /publication_training-materials.pdf/);
  assert.match(await read('read/about/index.html'), /behavioural psychology/);
  assert.match(await read('read/about/index.html'), /publication_training-materials.pdf#page=41/);
  assert.match(await read('read/upcoming/index.html'), /href="\/read\/conversations-beyond-the-ordinary\/"/);
  assert.match(await read('read/upcoming/index.md'), /https:\/\/warana\.xyz\/read\/security-machine\//);
  assert.match(await read('read/upcoming/index.md'), /https:\/\/warana\.xyz\/read\/coffee-machine\/.*California Institute for Machine Consciousness/);
  assert.doesNotMatch(await read('read/upcoming/index.md'), /KIKK|798 Multidisciplinary Residency/);
  assert.match(await read('read/about/index.md'), /KIKK Festival Art Trail.*https:\/\/warana\.xyz\/read\/coffee-machine\//);
  assert.match(await read('read/essays/who-serves-whom/index.html'), /<title>Who Serves Whom\? .*?emotional labour.*Jan Zuiderveld/i);
  assert.equal(new Set(listed.map(p=>p.url)).size,listed.length);
  assert.ok(articles.every(p=>p.subject && llms.includes(p.subject)));
  assert.match(await read('read/coffee-machine/index.html'), /<title>.*Coffee Machine.*Jan Zuiderveld/i);
  const known = new Set(works.map(w=>w.slug));
  assert.ok(fallback.includes('href="/read/security-machine/"'));
  assert.ok(known.has('security-machine'));
  for (const text of [sitemap, index, full, llms]) assert.ok(text.includes('/read/security-machine/'));
  assert.doesNotMatch(await read('read/security-machine/index.html'),/noindex/i);
  const referenceData = JSON.parse(await readFile(new URL('../src/assets/references.json',import.meta.url)));
  const records = Object.values(referenceData).flat();
  assert.equal(new Set(records.map(r=>r.url)).size,records.length);
  const sourceRows = async name => parseCsv(await readFile(new URL('../public/'+name+'.csv',import.meta.url), 'utf8'));
  const allRows = [...await sourceRows('all_presentations'), ...await sourceRows('selected_presentations')];
  const awardRows = await sourceRows('selected_awards');
  for (const ref of records) {
    for (const [source, examples] of [[ref.presentations,allRows],[ref.awards,awardRows]]) {
      for (const row of source || []) {
        assert.ok(examples.some(e=>e.year===row.year&&e.title===(row.sourceTitle||row.title)), 'Unknown archive row: '+row.year+' '+row.title);
      }
    }
    assert.equal(new URL(ref.url).protocol,'https:');
    assert.ok((ref.works||[]).every(k=>known.has(k)),ref.title);
    if(ref.event) {
      assert.ok(ref.works.length && ref.event.location && ref.event.name);
      assert.ok(Date.parse(ref.event.startDate)<=Date.parse(ref.event.endDate),ref.title);
    }
  }
  const before = await read('index.html');
  await buildReadable(out);
  assert.equal(await read('index.html'), before);
  assert.equal((await read('robots.txt')).split('Sitemap:').length, 2);
  for (const [slug,alias] of [['copy-machine','Dream Machine'], ['life-on','Life on FACT'], ['vending-machine-organoid','Organoid Vending Machine'], ['biodiesellm','BiodieseLLM']]) {
    const work = works.find(w=>w.slug===slug);
    const data = await read('read/'+slug+'/index.html');
    const graph = JSON.parse(data.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1])['@graph'];
    const art = graph.find(e=>e['@type']==='VisualArtwork');
    assert.ok(art.alternateName.includes(alias), 'Exact title needed for ' + slug);
    assert.ok(llms.split('\n').some(line=>line.includes(work.markdown) && line.includes(alias)),alias);
    assert.ok((await read('read/'+slug+'/index.md')).includes('Also presented as '+alias));
    assert.deepEqual(art.alternateName,work.aliases);
  }
  assert.match(await read('read/copy-machine/index.md'), /Dream Machine/);
  assert.match(await read('read/life-on/index.md'), /Life on FACT/);
  assert.match(await read('read/presentations/index.html'), /href="\/read\/coffee-machine\/"/);
});
