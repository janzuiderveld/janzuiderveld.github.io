import { chromium, firefox, webkit } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const base = process.env.PREVIEW_URL || 'http://127.0.0.1:8000';
const output = 'tmp/browser-verification/reading';
await mkdir(output, {recursive:true});
const engines = { chromium, firefox, webkit };
const catalogResponse = await fetch(base + '/read/catalog.json');
assert.equal(catalogResponse.status,200);
assert.match(catalogResponse.headers.get('content-type'), /json/);
const {pages} = await catalogResponse.json();
const shortlist = pages.filter(p => p.indexable);
const essays = shortlist.filter(p => p.kind === 'essay');
const works = shortlist.filter(p => p.kind === 'work');
for (const entry of shortlist) {
  const request = await fetch(base + new URL(entry.url).pathname, {cache:'no-store'});
  assert.equal(request.status,200,entry.slug);
  await request.body.cancel();
}
const results = [];
const problems = [];
const paint = async page => {
  await page.waitForSelector('pre');
  await page.waitForTimeout(1700);
};
const capture = async (page, name) => page.screenshot({path:output + '/' + name + '.png'});
async function tapLink(page, href, touch) {
  const match = page.locator('[data-link-overlay][data-href="' + href + '"]').first();
  // Only links near the viewport have overlays. Scroll the grid, not the document.
  for (let attempt=0;attempt<12;attempt++) {
    const box = await match.boundingBox({timeout:400}).catch(()=>null);
    if (box && box.y + box.height * .32 > 0 && box.y + box.height * .32 < page.viewportSize().height) {
      // The visible word is a little above the centre of its enlarged touch target.
      const x = box.x + box.width/2;
      const y = box.y + box.height * .32;
      if(touch) await page.touchscreen.tap(x,y);
      else await page.mouse.click(x,y);
      await page.waitForURL(new URL(href, base + '/').href,{timeout:6000});
      return;
    }
    const dy = box ? box.y - page.viewportSize().height / 2 : 215;
    await page.evaluate(deltaY=>document.querySelector('pre').dispatchEvent(new WheelEvent('wheel',{deltaY,bubbles:true,cancelable:true})),dy);
    await page.waitForTimeout(230);
  }
  throw Error('Cannot reach ' + href);
}
async function inspect(browser, engine, viewport, javaScriptEnabled) {
  const touch = viewport.width < 500;
  const id = [engine,viewport.width,javaScriptEnabled ? 'js':'static'].join('-');
  const context = await browser.newContext({viewport, javaScriptEnabled,hasTouch:touch, ...(engine!=='firefox' && touch ? {isMobile:true}:{})});
  await context.route('**/*', req => new URL(req.request().url()).origin === new URL(base).origin ? req.continue() : req.abort());
  // Embedded players (including blocked frames) must never run the site's storage setup.
  await context.addInitScript(origin => {
    if (window === window.top && location.origin === origin) sessionStorage.setItem('homeIntroRippleSeen','true');
  }, new URL(base).origin);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',r=>{if(r.status()>=400 && r.url().startsWith(base))errors.push(r.status()+' '+r.url());});
  try {
    await page.goto(base+'/',{waitUntil:'load'});
    const fallback = page.locator('#site-text-index');
    const note = '/read/for-agents/';
    assert.equal(await page.locator('head link[rel="describedby"]').getAttribute('href'),'https://warana.xyz'+note);
    assert.equal(await page.locator('body a[href*="'+note+'"], body [data-href*="'+note+'"]').count(),0);
    assert.doesNotMatch(await fallback.textContent(),/For AI agents/i);
    if(javaScriptEnabled){
      await paint(page);
      assert.equal(await fallback.isVisible(),false);
      const checkGrid = async () => {
        const links = page.locator('#root [data-href^="/read/"], #root [data-url^="/read/"], #root a[href^="/read/"], .reading-links');
        assert.equal(await links.count(),0);
        assert.equal(await fallback.isVisible(),false);
        assert.doesNotMatch(await page.locator('pre').first().textContent(),/\b(ESSAYS|INDEX|READ)\b/);
      };
      await checkGrid();
      await capture(page,id+'-grid');
      await tapLink(page,'/about',touch);
      await paint(page);
      await checkGrid();
      await capture(page,id+'-about');
      const cv = page.locator('#root [data-href^="/docs/jzuiderveld_CV.pdf"]').first();
      assert.match(await cv.getAttribute('data-href',{timeout:3000}),/^\/docs\/jzuiderveld_CV\.pdf\?v=[0-9a-f]{12}$/);
      const scholar = page.locator('#root [data-href^="https://scholar.google.com/"]').first();
      assert.equal(await scholar.getAttribute('data-href',{timeout:3000}),'https://scholar.google.com/citations?user=mTZpgswAAAAJ&hl=en');
      const studio = page.getByRole('link',{ name: 'Exhibition loans and commissions · studio@warana.xyz' });
      assert.equal(await studio.count(), 1);
      assert.equal(await studio.getAttribute('href'), 'mailto:studio@warana.xyz');
      assert.equal(await page.locator('#root pre a').count(), 0);
      assert.equal(await page.locator('#root a[href="/commissions"]').count(), 0);
      const journey = [];
      for(let step=0;step<42;step++){
        const frame=await page.locator('pre').first().textContent();
        journey.push(frame);
        if(frame.includes('SELECTED PRESENTATIONS') && !journey.slice(0,-1).some(f=>f.includes('SELECTED PRESENTATIONS'))) await capture(page,id+'-presentations');
        if(frame.includes('SELECTED PUBLICATIONS')) await capture(page,id+'-publications');
        if(/SELECTED PUBLICATIONS[\s\S]*2021/.test(journey.join('\n'))){
          await capture(page,id+'-end');
          break;
        }
        await page.evaluate(()=>document.querySelector('pre').dispatchEvent(new WheelEvent('wheel',{deltaY:innerHeight*.63,bubbles:true,cancelable:true})));
        await page.waitForTimeout(300);
      }
      const text=journey.join('\n');
      for(const word of ['warana.xyz','intersection','behavioural','investigates','vulnerability','autonomy','Honorary','aliveness','Zuiderveld','negotiating','SELECTED PRESENTATIONS','SELECTED AWARDS','SELECTED PUBLICATIONS','2021']){
        assert.ok(text.includes(word),id+' missing '+word);
      }
      assert.ok(text.includes('studio@warana.xyz'));
      assert.match(text,/Pre-sense/);
      assert.match(text,/KIKK/);
      assert.doesNotMatch(text,/GenAI on the fly/);
      assert.match(text,/SELECTED PUBLICATIONS[\s\S]*2021/);
      assert.doesNotMatch(text,/Aliveness is not explainable|that holds your gaze/);
      assert.doesNotMatch(text,/posthumanism|photocopiers, broadcast cameras|Grounded in cognitive science|We embed algorithms/);
      const order=['studio@warana.xyz','SELECTED PRESENTATIONS','SELECTED AWARDS','SELECTED PUBLICATIONS'];
      for(const [i,word] of order.entries()) if(i)assert.ok(text.indexOf(word)>text.indexOf(order[i-1]),id+' order '+word);
      // On phones, About's back control scrolls with the title.
      if (viewport.width < 1120) {
        await page.evaluate(()=>document.querySelector('pre').dispatchEvent(new WheelEvent('wheel',{deltaY:-10000,bubbles:true,cancelable:true})));
        await page.waitForTimeout(500);
      }
      await studio.focus();
      await page.waitForTimeout(300);
      const target = await studio.boundingBox();
      assert.ok(target && target.y >= 0 && target.y + target.height <= viewport.height, 'Keyboard focus must bring the studio email into view');
      assert.equal(await studio.evaluate(link => link.parentElement.scrollTop), 0);
      await page.keyboard.press('Home');
      await page.waitForTimeout(280);
      await tapLink(page,'/',touch);
      await paint(page);
      await checkGrid();
      await capture(page,id+'-back');
      for (const address of ['/presentations','/#copy','/#/coffee']) {
        await page.goto(base + address,{waitUntil:'domcontentloaded'});
        await paint(page);
        await checkGrid();
      }
      for (const project of works) {
        const path = new URL(project.visual).pathname;
        await page.goto(base+new URL(project.url).pathname);
        assert.equal(await page.locator('h1').textContent(),project.title);
        const visual = page.locator('a[href="' + path + '"]').first();
        await visual.click();
        await paint(page);
        await checkGrid();
        await page.goBack();
        await page.waitForURL(base+new URL(project.url).pathname,{timeout:6500});
        const photo = page.locator('a[href$="?photo=1"]').first();
        assert.equal(await photo.getAttribute('href'),path + '?photo=1');
        await photo.click({noWaitAfter:true});
        await page.waitForSelector('[data-photorealistic-visible="true"]',{state:'attached',timeout:8500});
        assert.ok(page.url().includes('photo=1'),project.title);
        assert.equal(await page.locator('.reading-links').count(),0);
        await page.goBack();
        await page.waitForURL(base+new URL(project.url).pathname,{timeout:6500});
      }
    }else{
      assert.ok(await fallback.isVisible());
      assert.equal(await fallback.locator('ol a').count(),works.length+essays.length);
      assert.equal(await fallback.locator('ol a').nth(1).getAttribute('href'), '/read/security-machine/');
      await capture(page,id+'-text');
      await fallback.getByRole('link',{name:'Jan Zuiderveld',exact:true}).first().click();
      await page.waitForURL(base+'/read/about/');
      assert.ok(await page.locator('#jan-zuiderveld').isVisible());
      await page.goBack();
      await fallback.locator('a[href="/read/essays/"]').click();
      await page.waitForURL(base+'/read/essays/');
    }
    await page.goto(base+'/read/');
    await page.getByRole('link',{name:'For AI agents',exact:true}).click();
    await page.waitForURL(base+note);
    assert.equal(await page.locator('h1').textContent(),'For AI agents');
    await page.goto(base+'/read/essays/');
    assert.equal(await page.locator('ol a').count(),10);
    await capture(page,id+'-essays');
    const approach = page.locator('main details > summary');
    assert.equal(await approach.innerText(),'Approach');
    const paragraphs = page.locator('main details p');
    assert.equal(await paragraphs.count(),5);
    assert.ok(!await paragraphs.first().isVisible());
    await approach.click();
    assert.ok(await paragraphs.first().isVisible());
    assert.match(await paragraphs.last().innerText(),/that holds your gaze\./);
    await approach.click();
    assert.ok(!await paragraphs.first().isVisible());
    await page.locator('ol a').first().click();
    await page.waitForURL(base+'/read/essays/who-serves-whom/');
    await capture(page,id+'-essay');
    await page.locator('article a[href="/read/coffee-machine/"]').click();
    await page.waitForURL(base+'/read/coffee-machine/');
    await capture(page,id+'-coffee');
    await page.locator('details > summary').first().click();
    assert.ok(await page.getByText('You thanked it.',{exact:false}).isVisible());
    await page.locator('main a[href="/read/essays/who-serves-whom/"]').click();
    assert.equal(await page.locator('article').count(),1);
    await page.goto(base+'/read/');
    for (const [file, sample] of [['cv','Guest Lecture for Networked Materiality'], ['thesis-2023','from mitigation to active restoration. Score: 8/10']]) {
      const summary = page.getByText('Other pages and formats',{exact:true});
      const href = '/read/'+file+'.txt';
      const link = page.locator('details a[href="'+href+'"]');
      assert.equal(await link.count(),1);
      assert.ok(!await link.isVisible());
      if (touch) await summary.tap(); else await summary.click();
      assert.ok(await link.isVisible());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
      const response = page.waitForResponse(r=>r.url()===base+href,{timeout:10000});
      if (touch) await link.tap(); else await link.click();
      const doc = await response;
      assert.ok([200,304].includes(doc.status()));
      assert.match(doc.headers()['content-type'],/^text\/plain/);
      await page.waitForURL(base+href);
      assert.ok((await page.locator('body').textContent()).includes(sample),file);
      await page.goto(base+'/read/');
    }
    const choose = async lang => {
      const link = page.locator('nav.languages a[hreflang="'+lang+'"]');
      const target = await link.getAttribute('href',{timeout:4000});
      if(touch) await link.tap();
      else await link.click();
      await page.waitForURL(base+target,{timeout:5000});
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
      assert.equal(await page.locator('nav.languages [aria-current="page"]').getAttribute('lang'),lang);
    };
    for(const lang of ['nl','de','fr','zh-Hans']){
      await choose(lang);
      assert.ok(await page.locator('.scope').isVisible());
      assert.equal(await page.locator('.summaries li > a[hreflang=en]').count(),works.length+essays.length);
      assert.ok(await page.locator('.languages a').evaluateAll(nodes=>nodes.every(a=>a.getBoundingClientRect().height>=24)));
      await capture(page,id+'-'+lang);
      const target = page.locator('.summaries a[href="/read/essays/who-serves-whom/"]');
      if(touch) await target.tap();
      else await target.click();
      await page.waitForURL(base+'/read/essays/who-serves-whom/');
      assert.equal(await page.locator('html').getAttribute('lang'),'en');
      await page.goBack();
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
      await choose('en');
    }
    // Inspect every static path with and without script execution.
    for(const entry of shortlist){
      const path = new URL(entry.url).pathname;
      const response = await page.goto(base + path);
      assert.ok([200,304].includes(response.status()),path);
      assert.equal(await page.locator('h1').textContent(),entry.title);
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),entry.url);
      const overflow = await page.evaluate(()=>document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow<=1,path+' overflows: '+overflow);
      if(entry.slug==='security-machine'){
        assert.equal(await page.locator('meta[name=robots]').count(),0);
        assert.equal(await page.locator('a[href="/security?photo=1"]').count(),1);
      }
      if(entry.slug==='about'){
        const bio = await page.locator('main').textContent();
        assert.match(bio,/the studio investigates the emergence of technological animism in everyday life\./);
        assert.match(bio,/We stage encounters in which humans/);
        assert.ok(bio.includes('make us attribute agency, aliveness and emotional significance to machines.'));
        assert.doesNotMatch(bio,/Our inquiry into technological animism/);
        assert.match(bio,/algorithmic intimacy, posthumanism/);
        assert.match(bio,/KIKK Festival Art Trail/);
        assert.match(bio,/Cinekid Festival/);
        assert.doesNotMatch(bio,/GenAI on the fly/);
        await capture(page,id+'-artist');
      }
      if(entry.slug==='upcoming'){
        const calendar = await page.locator('main').textContent();
        assert.match(calendar,/Pre-sense: The Topology of the Unmanifest/);
        assert.match(calendar,/19\/12\/2026 > 16\/01\/2027/);
        assert.doesNotMatch(calendar,/KIKK|798 Multidisciplinary Residency/);
      }
      if(entry.kind==='essay'){
        assert.equal(await page.locator('article').count(),1);
        assert.match(await page.locator('main .disclosure').textContent(),/language model/);
      }
    }
    assert.deepEqual(errors,[]);
    results.push({id,pages:shortlist.length,photoRoundTrips:javaScriptEnabled ? works.length : 0,errors});
    console.log('OK',id);
  }catch(e){
    await capture(page,id+'-failure').catch(()=>{});
    const message = String(e).split('\n').slice(0,3).join(' ');
    console.error('FAIL',id,page.url(),message,e.stack?.match(/at (inspect|tapLink) .*/)?.[0],errors);
    problems.push({id,url:page.url(),message,errors});
  }finally{await context.close();}
}
for(const engine of (process.env.CHECK_ENGINES || 'chromium,firefox,webkit').split(',')){
  const browser = await engines[engine].launch();
  try{
    for(const viewport of [{width:1280,height:720},{width:390,height:844}]){
      for(const js of [true,false])await inspect(browser,engine,viewport,js);
    }
  }finally{await browser.close();}
}
await writeFile(output + '/results.json', JSON.stringify({results,problems},null,2));
assert.deepEqual(problems,[]);
