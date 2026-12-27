// @vitest-environment node
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'vitest';
import { renderEdition } from './build-readable.mjs';

test('the studio name, short preview and media agree across the public editions', async () => {
  const { files, pages } = await renderEdition({home:await readFile(new URL('../index.html', import.meta.url), 'utf8'),robots:'',media: name => '/assets/' + encodeURIComponent(name)});
  const home = new JSDOM(files.get('index.html')).window.document;
  const title = 'Jan Zuiderveld · warana.xyz';
  const description = 'Performative installations by Jan Zuiderveld.';
  assert.equal(home.querySelector('h1').textContent, title);
  assert.equal(home.querySelector('[property="og:title"]').content, title);
  assert.equal(home.querySelector('[property="og:description"]').content, description);
  assert.equal(home.querySelector('[name="description"]').content, description);
  const schema = JSON.parse(home.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  assert.ok(schema.some(n => n.url === 'https://warana.xyz/' && n.name === title && n.description === description));
  assert.ok(files.get('llms.txt').startsWith('# ' + title + '\n'));
  assert.equal(JSON.parse(files.get('read/catalog.json')).publisher,'warana.xyz');
  for (const [file, text] of files) {
    if (file === 'read/thesis-2023.txt') continue;
    assert.ok(!/\bWarana\b(?!\.xyz)|\bWARANA\b(?!\.xyz)|warana\.xyz\.xyz/.test(text), file);
    assert.ok(!/interactive (?:\w+ )?installations?\b|interactieve installaties|interaktive[nr]? Installationen|installations interactives|互动装置|a vending machine can refuse you coffee/i.test(text), file);
  }
  for (const p of pages.filter(p=>p.kind==='work')) {
    assert.match(p.medium, /performative (?:\w+ )?installations?\b/i, p.slug);
  }
  assert.ok(files.get('read/coffee-machine/index.md').includes('A performative installation in which a vending machine exercises the right to refuse service.'));
  assert.ok(files.get('read/conversations-beyond-the-ordinary/index.md').includes('Interactive Art +'));
  assert.ok(files.get('read/about/index.md').includes('## warana.xyz\n'));
});

// Vitest owns the DOM environment. The build and node:test checks must also run
// on the older Pages build runtime without loading jsdom.
test('the rendered catalogue, citations and reading links describe the public HTML', async () => {
  const { files, pages } = await renderEdition({
    home: await readFile(new URL('../index.html', import.meta.url), 'utf8'),
    robots: '',
    media: name => '/assets/' + encodeURIComponent(name),
  });
  const read = name => {
    assert.ok(files.has(name), name);
    return files.get(name);
  };
  const home = read('index.html');
  const inventory = JSON.parse(read('read/catalog.json'));
  const listed = pages.filter(p => p.indexable);
  const works = listed.filter(p => p.kind === 'work');
  const llms = read('llms.txt');
  const full = read('llms-full.txt');
  const { DOMParser } = new JSDOM('').window;
  const parser = new DOMParser();
  const parse = html => parser.parseFromString(html, 'text/html');
  const landing = parse(home);
  const formats = new Map([
    ['/read/cv.txt','CV (plain text)'],
    ['/read/thesis-2023.txt','Master’s thesis, 2023 (plain text)'],
  ]);
  const reading = parse(read('read/index.html'));
  for (const [href, label] of formats) {
    const matches = reading.querySelectorAll('a[href="'+href+'"]');
    assert.equal(matches.length, 1, label);
    assert.equal(matches[0].textContent,label);
    assert.equal(matches[0].closest('details').querySelector('summary').textContent,'Other pages and formats');
    assert.ok(!matches[0].closest('details').open);
    assert.ok(read('read/index.md').includes('https://warana.xyz'+href));
    assert.ok(read(href.slice(1)).includes('Jan Zuiderveld'));
    assert.ok(!read('sitemap.xml').includes(href) && !home.includes(href));
    assert.deepEqual([...files].filter(([key,body])=>key.endsWith('.html') && body.includes(href)).map(([key])=>key),['read/index.html']);
  }
  const descriptions = [landing.querySelector('meta[name="description"]').content, ...listed.map(p=>p.description)];
  assert.equal(new Set(descriptions).size, descriptions.length);
  assert.deepEqual(descriptions.filter(s=>s.length<40 || s.length>160), [], 'Check public descriptions including localised indexes');
  assert.match(listed.find(p=>p.slug==='about').description, /broadcast cameras/i);
  assert.ok(JSON.parse(landing.querySelector('script[type="application/ld+json"]').textContent)['@graph'].some(n=>n['@type']==='WebSite'));
  for (const p of listed) {
    const file = new URL(p.url).pathname.slice(1);
    const doc = parse(read(file + 'index.html'));
    const md = read(file + 'index.md');
    assert.equal(doc.querySelectorAll('h1').length,1);
    assert.ok(doc.title.includes('Jan Zuiderveld'),p.slug);
    assert.ok(doc.title.length <= 70 && doc.title.includes(p.title), doc.title);
    if (p.kind === 'essay') {
      const short = p.shortSubject ?? p.subject;
      assert.ok(short.trim());
      assert.equal(doc.title, [p.title, short, 'Jan Zuiderveld'].join(' | '));
      assert.equal(doc.querySelector('meta[property="og:title"]').content, p.title + ' · ' + p.subject);
      assert.ok(llms.includes(p.subject));
    }
    assert.equal(doc.querySelector('meta[property="og:description"]').content,p.description);
    assert.equal(doc.querySelector('meta[name="description"]').content,p.description);
    const graph = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
    assert.equal(doc.querySelector('header .wordmark').textContent, 'warana.xyz');
    const folio = doc.querySelector('.folio').textContent;
    if (p.kind === 'essay') assert.match(folio, /^Essay \d+ \/ \d+\s+·\s+Jan Zuiderveld$/);
    else assert.ok(folio.includes('warana.xyz'), p.slug);
    assert.equal(doc.querySelector('meta[property="og:site_name"]').content,'warana.xyz');
    for (const type of ['Organization','WebSite']) assert.equal(graph.find(n=>n['@type']===type).name,'warana.xyz');
    assert.ok(graph.find(n=>n.name==='Jan Zuiderveld'&&n['@type']==='Person'));
    assert.ok(graph.some(n=>n.url===p.url));
    assert.ok(llms.includes(p.markdown));
    assert.ok(full.includes(md.trim()));
    assert.ok(!md.includes('undefined'));
    for (const a of doc.links) {
      const href = a.getAttribute('href');
      if(href.startsWith('/read/')&&!href.endsWith('.json')&&!formats.has(href)) assert.ok(inventory.pages.some(x=>x.url==='https://warana.xyz'+href),href);
    }
    if (!['work','essay'].includes(p.kind)) continue;
    assert.ok(p.summary.length>55 && p.topics.length >= 2,p.slug);
    const homeLink = landing.querySelector('a[href="/'+file+'"]');
    assert.ok(homeLink.closest('li').textContent.includes(p.summary),p.slug);
    assert.ok(llms.includes(p.summary));
    assert.ok(doc.querySelector('main').textContent.includes('Jan Zuiderveld'));
    assert.ok(doc.querySelector('main').textContent.includes(p.summary));
    assert.ok(md.includes(p.summary));
    assert.ok(p.topics.every(t=>md.includes(t)&&doc.querySelector('main').textContent.includes(t)));
    if (p.kind==='work') {
      const work = graph.find(n=>n['@type']==='VisualArtwork');
      assert.equal(work.artform,'Performative installation');
      assert.ok(work?.creator?.length);
      for (const ref of p.references) {
        assert.ok([...doc.links].some(a=>a.href===ref.url), p.slug+' missing '+ref.title);
      }
      assert.ok(work.artMedium && doc.querySelector('main').textContent.includes(work.artMedium));
      if(p.slug==='coffee-machine') {
        assert.match(md,/Can Meeple Escape the Neurophoria\?/);
        assert.ok(graph.find(n=>n['@type']==='ExhibitionEvent'&&n.name.includes('Neurophoria')&&n.workFeatured['@id']===work['@id']));
      }
      assert.ok(doc.querySelector('main a[href^="/read/essays/"]'));
      assert.ok(!md.startsWith('An interactive AI installation'));
      if (p.slug==='biodiesellm') assert.equal(work.creator.length,3);
      if (p.slug==='vending-machine-organoid') assert.equal(work.creator.length,2);
    } else {
      const article = graph.find(n=>n['@type']==='Article');
      assert.equal(article.headline,doc.querySelector('h1').textContent);
      assert.deepEqual(article.citation.map(x=>x.url),Array.from(doc.querySelectorAll('article a[href^="https:"]'),a=>a.href));
      assert.ok(doc.querySelector('.disclosure').textContent.includes('language model'));
      assert.match(md,/generated/i);
      const words = doc.querySelector('article').textContent.trim().split(/\s+/).length;
      assert.ok(words >= 150 && words <= 350, `${p.slug}: expected a short curatorial essay, got ${words} words`);
      assert.ok(doc.querySelector('article a[href^="https:"]'),p.slug + ' needs a reference in the text');
      const connected = works.filter(w=>doc.querySelector('article a[href="'+new URL(w.url).pathname+'"]'));
      assert.ok(connected.length,p.slug);
      for(const w of connected) assert.ok((read('read/'+w.slug+'/index.html')).includes('href="/'+file+'"'),w.slug+' -> '+p.slug);
    }
  }
});

test('venue titles lead to the relevant year and source, while work titles lead to the studio', async () => {
  const { files, pages } = await renderEdition({home:'',robots:'',media:()=>''});
  const read = slug => new JSDOM(files.get('read/'+slug+'/index.html')).window.document;
  const all = read('presentations');
  const anchors = [...all.querySelectorAll('tbody td:nth-child(2) a')];
  assert.ok(anchors.length>=20);
  const external = href => new URL(href).protocol === 'https:';
  const press = new Set([...read('press').querySelectorAll('li > a')].map(a=>a.href));
  for (const a of anchors) {
    assert.ok(external(a.href)&&press.has(a.href),a.href);
    const md = files.get('read/presentations/index.md');
    assert.ok(md.includes('['+a.textContent+'](<'+a.href+'>)'));
  }
  const byTitle=(doc,title)=>[...doc.links].find(a=>a.textContent===title)?.getAttribute('href');
  assert.match(byTitle(all,'Respirare'),/^https:\/\/sign2\.nl\/events\//);
  assert.match(byTitle(all,'Big Dada'),/^https:\/\/arti\.nl\//);
  assert.match(byTitle(read('life-on'),'Respirare'),/^https:\/\/sign2\.nl\/events\//);
  assert.equal(byTitle(all,'Life on _'),'/read/life-on/');
  assert.match(byTitle(read('about'),'KIKK Festival Art Trail'),/^https:\/\/www\.info-lux\.com\//);
  assert.doesNotMatch(read('upcoming').querySelector('main').textContent,/KIKK|798 Multidisciplinary Residency/);
  for (const page of ['upcoming','about','presentations']) {
    assert.equal(byTitle(read(page),'Pre-sense: The Topology of the Unmanifest'),'https://www.boundedspace.cn/exhibitions/45?lang=en');
    assert.equal(byTitle(read(page),'Security Machine'),'/read/security-machine/');
  }
  assert.match(read('upcoming').querySelector('main').textContent,/19\/12\/2026 > 16\/01\/2027/);
  assert.match(byTitle(read('upcoming'),'Hello Worlds!'),/^https:\/\/ars\.electronica\.art\//);
  const lookup=doc=>[...doc.querySelectorAll('tbody tr')].filter(tr=>tr.cells[1].textContent==='PublicSpaces');
  const rows=lookup(all);
  assert.equal(rows.length,2);
  assert.match(rows.find(tr=>tr.cells[0].textContent==='2024').cells[1].querySelector('a').href,/conference\.publicspaces\.net\/en\/session\/coffee-machine$/);
  assert.match(rows.find(tr=>tr.cells[0].textContent==='2023').cells[1].querySelector('a')?.href,/conference\.publicspaces\.net\/en\/session\/art-fair-2$/);
  assert.match(byTitle(all,'BODEGA'),/amsterdamsfondsvoordekunst\.nl/);
  assert.match(byTitle(read('copy-machine'),'BODEGA'),/amsterdamsfondsvoordekunst\.nl/);
  assert.match(byTitle(read('about'),'Waag Futurelab'),/ddw\.nl\/nl\/programma\/archief\/2023/);
  assert.match(byTitle(all,'Artificial Intelligence - Beyond the Doomsday Scenarios, Back to Reality'),/ddw\.nl\//);
  assert.match(byTitle(read('about'),'iii Research Residency Award'),/kabk\.nl/);
  assert.match(byTitle(read('about'),'Ars Electronica Workshops'),/ars\.electronica\.art/);
  const about=read('about');
  const award=[...about.querySelectorAll('table')].find(t=>t.caption.textContent==='Selected awards');
  assert.ok(award.querySelector('a[href*="archive.aec.at/prix/"]'));
  const listed=pages.filter(p=>p.kind==='work');
  assert.ok(listed.every(p=>p.references.every(r=>!('presentations' in r)&&!('awards' in r))), 'build-only row names stay out of public JSON');
});

test('only the index has parallel languages, with real text, reciprocal links and English destinations', async () => {
  const { files, pages } = await renderEdition({home:'',robots:'',media:()=>''});
  const names = {en:'English', nl:'Nederlands', de:'Deutsch', fr:'Français', 'zh-Hans':'简体中文'};
  const root = lang => lang==='en' ? '/read/' : '/read/'+lang.toLowerCase()+'/';
  const address = lang => 'https://warana.xyz'+root(lang);
  const versions = Object.keys(names);
  const expected = new Map(versions.map(lang=>[lang,address(lang)]));
  expected.set('x-default',address('en'));
  const all = pages.filter(p=>p.indexable&&['work','essay'].includes(p.kind));
  const texts = new Map(all.map(p=>[p.slug,new Set()]));
  for (const [lang,name] of Object.entries(names)) {
    const prefix = root(lang).slice(1);
    const doc = new JSDOM(files.get(prefix+'index.html')).window.document;
    const md = files.get(prefix+'index.md');
    assert.equal(doc.documentElement.lang,lang);
    assert.equal(doc.querySelector('link[rel="canonical"]').href,address(lang));
    assert.equal(doc.querySelector('meta[property="og:url"]').content,address(lang));
    assert.ok(doc.querySelector('meta[property="og:locale"]'));
    const alternate = [...doc.querySelectorAll('head link[rel="alternate"][hreflang]')];
    assert.equal(alternate.length,expected.size);
    assert.deepEqual(new Map(alternate.map(a=>[a.hreflang,a.href])),expected);
    const graph = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
    const index = graph.find(n=>n['@type']==='CollectionPage');
    assert.equal(index.inLanguage,lang);
    assert.equal(index.mainEntity.itemListElement.length,21);
    const chooser = doc.querySelector('nav.languages[aria-label]');
    assert.equal(chooser.querySelector('[aria-current="page"]').textContent,name);
    assert.equal(chooser.querySelectorAll('a').length,4);
    for(const to of versions.filter(v=>v!==lang)){
      const a=chooser.querySelector('a[hreflang="'+to+'"]');
      assert.equal(a.lang,to);
      assert.equal(a.textContent,names[to]);
      assert.equal(a.getAttribute('href'),root(to));
      assert.ok(md.includes(address(to)));
    }
    const items = [...doc.querySelectorAll('main .summaries li')];
    assert.equal(items.length,21);
    assert.ok(!doc.querySelector('meta[name=robots]'));
    assert.ok(!/undefined|null/.test(md));
    assert.ok(files.get('sitemap.xml').includes('<loc>'+address(lang)+'</loc>'));
    assert.ok(files.get('llms.txt').includes(address(lang)+'index.md'));
    assert.ok(files.get('llms-full.txt').includes(md.trim()));
    assert.equal(JSON.parse(files.get('read/catalog.json')).pages.find(p=>p.url===address(lang)).language,lang);
    for(const page of all) {
      const link = doc.querySelector('main .summaries li > a[href="'+new URL(page.url).pathname+'"]');
      assert.equal(link.textContent,page.title);
      const copy=link.closest('li').querySelector('p').textContent;
      assert.ok(copy.length>=14,page.slug);
      assert.ok(md.includes(copy));
      texts.get(page.slug).add(copy);
      if(lang!=='en'){
        assert.equal(link.hreflang,'en');
        assert.equal(link.lang,'en');
        assert.ok(link.closest('li').textContent.includes('[EN]'));
      }
    }
    if(lang!=='en'){
      assert.ok(doc.querySelector('.scope').textContent.includes('[EN]'));
      for(const author of ['Jan Zuiderveld','Gökay Atabek','Ritsert Mans','Xinyi Zhang'])assert.ok(md.includes(author));
      assert.ok(!md.includes('Visual edition:'));
      assert.ok(!md.includes('Under construction'));
      assert.ok(doc.querySelector('main .disclosure'));
    }
  }
  for(const [key,translations] of texts)assert.equal(translations.size,5,key);
  for(const page of pages.filter(p=>!versions.some(lang=>address(lang)===p.url))){
    const source=files.get(new URL(page.url).pathname.slice(1)+'index.html');
    assert.doesNotMatch(source,/<link [^>]*hreflang=/,page.slug);
  }
});

test('the artist bio is a single, complete source across HTML, Markdown and structured discovery', async () => {
  const { files } = await renderEdition({home:await readFile(new URL('../index.html', import.meta.url),'utf8'),robots:'',media:()=>''});
  const read = prefix=>new JSDOM(files.get(prefix+'index.html')).window.document;
  const about=read('read/about/');
  const home=read('');
  const biography=(await readFile(new URL('../src/assets/artist-bio.txt',import.meta.url),'utf8')).trim();
  assert.equal(biography.split('\n\n').length,3);
  assert.match(biography,/emergence of technological animism in everyday life/);
  assert.match(biography,/photocopiers, broadcast cameras and other familiar infrastructures/);
  assert.doesNotMatch(biography,/surveillance cameras?/i);
  assert.match(biography,/algorithmic intimacy, posthumanism/);
  assert.equal(about.querySelector('h1#jan-zuiderveld').textContent,'Jan Zuiderveld');
  assert.equal([...about.querySelectorAll('main>p:not(.folio)')].slice(0,3).map(p=>p.textContent).join('\n\n'),biography);
  assert.ok(about.querySelector('main').textContent.includes('warana.xyz is an artistic studio'));
  assert.ok(about.querySelector('main').textContent.includes('initiated by artist-researcher Jan Zuiderveld'));
  for(const name of ['read/about/index.md','llms-full.txt'])assert.ok(files.get(name).includes(biography),name);
  assert.equal(JSON.parse(files.get('read/catalog.json')).pages.find(p=>p.slug==='about').biography,biography);
  assert.ok(home.getElementById('site-text-index').textContent.includes(biography.split('\n\n')[0]));
  assert.equal(home.querySelectorAll('#site-text-index .summaries a').length,21);
  assert.ok(home.querySelector('a[href="/read/essays/"]'));
  assert.ok(home.querySelector('a[href="/read/about/"]'));
  const graph=doc=>JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  const person=doc=>graph(doc).find(n=>n['@type']==='Person');
  const scholar='https://scholar.google.com/citations?user=mTZpgswAAAAJ&hl=en';
  assert.equal([...about.links].find(a=>a.textContent==='Google Scholar')?.href,scholar);
  assert.ok(files.get('read/about/index.md').includes('[Google Scholar](<'+scholar+'>)'));
  assert.ok(person(home).sameAs.includes(scholar));
  assert.deepEqual(person(about).sameAs,person(home).sameAs);
  assert.equal(home.querySelector('link[rel="alternate"][type="text/markdown"]')?.getAttribute('href'),'/read/index.md');
  assert.equal(person(home)['@id'],person(about)['@id']);
  assert.equal(person(about).description,biography.split('\n\n')[0]);
  assert.equal(graph(about).find(n=>n.url==='https://warana.xyz/read/about/'&&n.mainEntity).mainEntity['@id'],person(about)['@id']);
  const root=graph(home).find(n=>n['@id']==='https://warana.xyz/#page');
  assert.equal(root.mainEntity.itemListElement.filter(x=>x.url.includes('/read/essays/')).length,10);
  assert.ok(root.hasPart.some(x=>x.url==='https://warana.xyz/read/essays/'));
  assert.ok(root.hasPart.some(x=>x.url==='https://warana.xyz/read/about/'));
});


test('the studio address is below the introduction and Security Machine is linked below Personal Audio Guide and remains searchable', async () => {
  const { files, pages } = await renderEdition({home:await readFile(new URL('../index.html', import.meta.url), 'utf8'),robots:'',media: name => '/assets/' + encodeURIComponent(name)});
  const doc = path => new JSDOM(files.get('read/'+path+'/index.html')).window.document;
  const studio = doc('about').querySelector('main > section');
  const intro = (await readFile(new URL('../src/assets/studio-intro.txt', import.meta.url), 'utf8')).trim();
  assert.match(intro, /Working at the intersection of artificial intelligence, behavioural psychology and contemporary installation art, the studio investigates the emergence of technological animism in everyday life\./);
  assert.equal([...studio.querySelectorAll('p')].slice(0, -1).map(p => p.textContent).join('\n\n'), intro);
  assert.match(intro,/We stage encounters in which humans find themselves negotiating/);
  const sections = [...doc('about').querySelectorAll('main h2, main summary')].map(e=>e.textContent.trim());
  assert.ok(intro.includes('make us attribute agency, aliveness and emotional significance to machines.'));
  assert.equal(sections.at(-1),'Selected publications');
  assert.ok(!sections.includes('Approach'));
  assert.doesNotMatch(doc('about').querySelector('main').textContent,/Our inquiry into technological animism/);
  const approach = (await readFile(new URL('../src/assets/studio-approach.txt',import.meta.url), 'utf8')).trim();
  const essays = doc('essays');
  const fold = essays.querySelector('main details');
  assert.equal(fold.querySelector('summary').textContent,'Approach');
  assert.ok(!fold.open);
  assert.equal([...fold.querySelectorAll('p')].map(p=>p.textContent).join('\n\n'), approach.replaceAll('//',''));
  assert.equal(essays.querySelectorAll('.summaries li').length,10);
  assert.ok(fold.compareDocumentPosition(essays.querySelector('.summaries')) & 4);
  for(const name of ['read/essays/index.md','llms-full.txt']){
    const text=files.get(name);
    assert.ok(text.includes('## Approach\n\n'+approach.replaceAll('//','*')),name);
    assert.equal(text.split('## Approach\n').length,2,name);
  }
  for (const name of ['read/about/index.md', 'llms-full.txt']) {
    const text=files.get(name);
    assert.ok(text.includes(intro), name);
    const start=text.indexOf(intro);
    const publications=text.indexOf('## Selected publications',start);
    assert.ok(publications>start,name);
    if(name==='read/about/index.md')assert.doesNotMatch(text,/## Approach|Our inquiry into technological animism/);
  }
  assert.match(studio.textContent, /academic and art contexts\.\s*Exhibition loans and commissions\s*studio@warana\.xyz/);
  assert.equal(studio.querySelector('a[href="mailto:studio@warana.xyz"]').textContent,'studio@warana.xyz');
  assert.equal(studio.querySelector('p:last-child').textContent.trim(), 'Exhibition loans and commissions\nstudio@warana.xyz');
  assert.ok(files.get('read/about/index.md').includes('[studio@warana.xyz](<mailto:studio@warana.xyz>)'));
  const security=pages.find(p=>p.slug==='security-machine');
  assert.equal(security?.indexable, true);
  assert.equal(security.visual,'https://warana.xyz/security');
  const home = new JSDOM(files.get('index.html')).window.document;
  const links = [...home.querySelectorAll('#site-text-index ol a')].map(a => a.getAttribute('href'));
  assert.deepEqual(links.slice(0, 3), ['/read/personal-audio-guide/', '/read/security-machine/', '/read/biodiesellm/']);
  assert.equal(links.filter(href => href === '/read/security-machine/').length, 1);
  const page = doc('security-machine');
  assert.ok(!page.querySelector('meta[name="robots"]'));
  const graph=JSON.parse(page.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  assert.ok(graph.some(x=>x['@type']==='VisualArtwork'&&x.name==='Security Machine'));
  assert.ok(graph.some(x=>x['@type']==='ExhibitionEvent'&&x.name.startsWith('Pre-sense')));
  assert.ok(page.querySelector('a[href="/security"]'));
  assert.ok(files.get('read/security-machine/index.md').includes('The belt inches back.'));
  assert.equal(page.querySelector('h1').textContent,'Security Machine');
  assert.match(page.querySelector('figure img').alt,/Security Machine.*tray.*BOUNDED SPACE/);
  assert.match(page.querySelector('figure img').src,/security-bounded-space-white/);
  assert.ok(page.querySelector('a[href="/security?photo=1"]'));
  assert.ok(page.querySelector('a[href="https://www.boundedspace.cn/exhibitions/45?lang=en"]'));
  assert.ok(page.querySelector('a[href="/read/essays/the-intimacy-of-surveillance/"]'));
  assert.match(page.querySelector('main').textContent,/You give very little away\. The belt inches back\./);
  assert.match(page.querySelector('main').textContent,/Edited photograph/);
  const indexes = ['','nl/','de/','fr/','zh-hans/','press/'];
  for (const name of ['llms.txt','llms-full.txt','sitemap.xml','read/catalog.json',...indexes.flatMap(p=>['md','html'].map(ext=>'read/'+p+'index.'+ext))]) {
    assert.ok(files.get(name).includes('/read/security-machine/'),name);
  }
  assert.ok(![...files.values()].some(content=>content.includes('#/commissions')));
});

test('size, needs and the studio address stand under the text of the works that have a production sheet', async () => {
  const { files, pages } = await renderEdition({home:'',robots:'',media:()=>''});
  const {request, works} = JSON.parse(await readFile(new URL('../src/assets/production-lines.json', import.meta.url), 'utf8'));
  const listed = pages.filter(p=>p.kind==='work');
  assert.deepEqual(Object.keys(works).filter(title=>!listed.some(p=>p.title===title)), []);
  for (const page of listed) {
    const file = 'read/'+page.slug+'/index.';
    const main = new JSDOM(files.get(file+'html')).window.document.querySelector('main');
    const line = works[page.title];
    const found = [...main.querySelectorAll('p')].filter(p=>p.textContent.includes(request));
    assert.equal(found.length, line ? 1 : 0, page.slug);
    assert.equal(files.get(file+'md').split(request).length, line ? 2 : 1, page.slug);
    if (!line) continue;
    assert.equal(found[0].textContent, line+' '+request+' studio@warana.xyz');
    assert.equal(found[0].querySelector('a').getAttribute('href'), 'mailto:studio@warana.xyz');
    assert.equal(found[0].previousElementSibling.textContent, page.medium);
    for (const name of [file+'md', 'llms-full.txt']) {
      assert.ok(files.get(name).includes('\n\n'+line+' '+request+' [studio@warana.xyz](<mailto:studio@warana.xyz>)\n'), name);
    }
  }
});

test('exhibition enquiries go to the studio from the page of every work', async () => {
  const { files, pages } = await renderEdition({home:'',robots:'',media:()=>''});
  const works = pages.filter(p=>p.kind==='work');
  assert.ok(works.length);
  for (const {slug} of works) {
    const file = 'read/'+slug+'/index.';
    const links = [...new JSDOM(files.get(file+'html')).window.document.querySelectorAll('a')];
    assert.deepEqual(links.filter(a=>a.textContent==='Exhibition enquiries').map(a=>a.getAttribute('href')), ['mailto:studio@warana.xyz'], slug);
    assert.ok(files.get(file+'md').includes('[Exhibition enquiries](<mailto:studio@warana.xyz>)'), slug);
  }
});

test('every address of the animated site has a file that describes that page', async () => {
  const home = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const { files, pages } = await renderEdition({home,robots:'',media: name => '/assets/' + encodeURIComponent(name)});
  const {pages: addresses, aliases} = JSON.parse(await readFile(new URL('../src/assets/site-pages.json', import.meta.url), 'utf8'));
  assert.ok(addresses.length > 15);
  for (const [address, path] of [...addresses.slice(1).map(p => [p, p]), ...Object.entries(aliases)]) {
    const html = files.get(address.slice(1) + '.html');
    assert.ok(html, address);
    assert.equal(files.get(address.slice(1) + '/index.html'), html);
    const doc = new JSDOM(html).window.document;
    const text = pages.find(p => p.visual === 'https://warana.xyz' + path);
    const head = selector => doc.querySelectorAll(selector);
    assert.equal(doc.title, new JSDOM(home).window.document.title);
    assert.ok(doc.querySelector('script[src="/src/main.tsx"]'), address + ' starts the site');
    assert.equal(head('link[rel="canonical"]').length, 1);
    assert.equal(doc.querySelector('link[rel="canonical"]').href, 'https://warana.xyz' + path);
    assert.equal(doc.querySelector('[property="og:url"]').content, 'https://warana.xyz' + path);
    assert.ok(doc.querySelector('[property="og:title"]').content.startsWith(text.title));
    assert.equal(head('meta[name="description"]').length, 1);
    assert.equal(doc.querySelector('meta[name="description"]').content, text.description);
    assert.equal(Boolean(doc.querySelector('meta[name="robots"]')), !text.indexable);
    assert.equal(doc.querySelector('#site-text-index h1').textContent, text.title);
    assert.ok(doc.querySelector(`#site-text-index a[href="${new URL(text.url).pathname}"]`));
    assert.doesNotMatch(html, /WARANA_/);
  }
  assert.ok(new JSDOM(files.get('coffee.html')).window.document.querySelector('[property="og:image"]'));
  // Search engines keep finding the text pages, as before.
  assert.doesNotMatch(files.get('sitemap.xml'), /warana\.xyz\/coffee</);
  for (const [name, content] of files) assert.doesNotMatch(content, /(?:warana\.xyz|")\/#(?:\/|guide|coffee)/, name + ' still links to an old address');
});
