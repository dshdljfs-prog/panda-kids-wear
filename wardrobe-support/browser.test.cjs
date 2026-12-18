/* Playwright + local Firestore Emulator. Builds no production writes and uses mock identities. */
const assert = require('node:assert/strict');
const {join, resolve, extname} = require('node:path');
const {readFileSync, mkdirSync} = require('node:fs');
const {createServer} = require('node:http');
const {chromium} = require('playwright');
const {initializeTestEnvironment} = require('@firebase/rules-unit-testing');
const {doc, setDoc, updateDoc, getDoc} = require('firebase/firestore');

const root = resolve(__dirname,'..');
const project = 'demo-panda-wardrobe';
const emulator = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^127\.0\.0\.1:\d+$/.test(emulator || '') || !process.env.PANDA_RULES || !process.env.PANDA_SHOTS) throw Error('Loopback test emulator, rules file and screenshot directory required');
const shots = process.env.PANDA_SHOTS;
mkdirSync(shots,{recursive:true});
const mockInit = `(()=>{
  const original = firebase.initializeApp.bind(firebase);
  firebase.initializeApp = (config) => original({...config,projectId:${JSON.stringify(project)},authDomain:'example.test'});
  const originalDb = firebase.firestore;
  let real;
  function testFirestore(){
    if (real) return real;
    real=originalDb.call(firebase);
    const u=window.testIdentity;
    const opt=u?{mockUserToken:{sub:u.uid,email:u.email,email_verified:!!u.emailVerified}}:undefined;
    real.useEmulator('127.0.0.1', ${Number(emulator.split(':')[1])}, opt);
    return real;
  }
  Object.assign(testFirestore,originalDb);
  firebase.firestore=testFirestore;
  firebase.auth = () => ({getRedirectResult:async()=>null,onAuthStateChanged(fn){setTimeout(()=>fn(window.testIdentity||null),20);return ()=>{};}});
})();`;
const mime = {'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.ico':'image/x-icon'};
const server = createServer((req,res) => {
  const url = new URL(req.url,'http://127.0.0.1');
  if (url.pathname === '/fixture-init.js') {res.writeHead(200,{'Content-Type':mime['.js']});res.end(mockInit);return;}
  const file = resolve(root, '.' + url.pathname);
  if (!file.startsWith(root + '/')) {res.writeHead(404);res.end();return;}
  try {
    const ext=extname(file); let data=readFileSync(file);
    if (ext === '.html') data=data.toString().replace('connect-src \'self\'','connect-src \'self\' http://' + emulator).replace(/(<script src="(?:\.\.\/)?js\/core\.js\?)/,'<script src="/fixture-init.js"></script>\n$1');
    if (url.pathname === '/js/page-admin.js') {
      const src=data.toString();
      data=src.replace('const TABS = [[','const TABS = [["wardrobe", "دولاب باندا الذكي", "tag"],[').replace('  if (tab === "dashboard") return dashPane(pane);','  if (tab === "wardrobe" && ME.owner) return window.PKWWardrobeAdmin.render(pane);\n  if (tab === "dashboard") return dashPane(pane);');
    }
    if (url.pathname === '/js/core.js') {
      data=data.toString().replace('["contact.html", t("contact")]]','["contact.html", t("contact")], ["wardrobe.html", S.lang === "ar" ? "دولاب باندا الذكي" : "Smart Wardrobe"]]');
    }
    res.writeHead(200,{'Content-Type':mime[ext]||'application/octet-stream'});res.end(data);
  } catch (_) {res.writeHead(404);res.end();}
});

(async()=>{
  const env=await initializeTestEnvironment({projectId:project,firestore:{rules:readFileSync(process.env.PANDA_RULES,'utf8')}});
  const firebaseDir=resolve(require.resolve('firebase/package.json'),'..');
  let browser;
  const errors=[];
  try {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx)=>{
      const db=ctx.firestore();
      const write=(id,data)=>setDoc(doc(db,'pkw_products',id),data);
      const common={cat:'boys',sizes:['2-3','3-4','4-5'],stock:8,createdAt:1};
      await Promise.all([
        write('fixture-tee',{...common,name_ar:'تيشيرت باندا قطن',name_en:'Panda cotton tee',price:380,images:['assets/photos/boys-oversized-cotton-tee-1.jpg'],colors:[{name_en:'black'}]}),
        write('fixture-joggers',{...common,name_ar:'بنطلون جوغر',name_en:'Jogger pants',price:470,images:['assets/photos/boys-jogger-pants-1.jpg'],colors:[{name_en:'white'}]}),
        write('fixture-sneakers',{...common,name_ar:'كوتشي أبيض',name_en:'White sneakers',price:520,images:['assets/photos/kids-white-sneakers-1.jpg'],colors:[{name_en:'white'}]}),
        setDoc(doc(db,'pkw_admin','panel'),{hash:'fixture-panel-session'}),
        setDoc(doc(db,'pkw_public','config'),{maintenance:false})
      ]);
    });
    await new Promise((r)=>server.listen(0,'127.0.0.1',r));
    const origin=`http://127.0.0.1:${server.address().port}`;
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
    async function open({identity=null,width=360,height=900,href='/wardrobe.html'}={}){
      const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
      await ctx.addInitScript(({identity})=>{window.testIdentity=identity;if(identity?.emailVerified)sessionStorage.setItem('pkw_panel_sess',JSON.stringify({hash:'fixture-panel-session',at:Date.now()}));},{identity});
      await ctx.route('**/*', async(r)=>{
        const url=new URL(r.request().url());
        if (url.hostname==='www.gstatic.com' && /firebase-(app|auth|firestore)-compat\.js$/.test(url.pathname)) {
          const file=url.pathname.split('/').at(-1);
          return r.fulfill({status:200,contentType:mime['.js'],body:file==='firebase-auth-compat.js'?'':readFileSync(join(firebaseDir,file))});
        }
        if (url.hostname==='127.0.0.1' || url.hostname==='fonts.googleapis.com' || url.hostname==='fonts.gstatic.com') return r.continue();
        return r.abort();
      });
      const page=await ctx.newPage(); page.on('pageerror',(e)=>errors.push(e.message));
      await page.goto(origin+href); return {ctx,page};
    }
    const patient = (pg, text) => pg.getByText(text,{exact:true}).first().waitFor({timeout:16000});
    const first=await open();
    await patient(first.page,'دولابك يبدأ من هنا');
    await first.page.screenshot({path:join(shots,'wardrobe-guest-360.png'),fullPage:false});
    await first.ctx.close();
    const alice={uid:'fixture-alice',email:'alice@example.test'};
    const mobile=await open({identity:alice});
    const p=mobile.page;
    await patient(p,'تيشيرت باندا قطن');
    const saved=()=>p.locator('section[aria-labelledby="wd-saves"]');
    const action=(kind,id,base=p)=>base.locator(`[data-wd-act="${kind}"][data-id="${id}"]`).first();
    await action('save','fixture-tee').click();
    await action('draft','fixture-tee',saved()).waitFor();
    await action('save','fixture-joggers').click();
    await action('draft','fixture-joggers',saved()).waitFor();
    await action('draft','fixture-tee',saved()).click();
    await action('draft','fixture-joggers',saved()).click();
    await p.locator('select[data-size-for="fixture-tee"]').selectOption('3-4');
    await p.locator('#wd-title').fill('طقم خروجة خاص');
    await p.getByRole('button',{name:'احفظ الطقم',exact:true}).click();
    await patient(p,'طقم خروجة خاص');
    await p.screenshot({path:join(shots,'wardrobe-mobile-360.png')});
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360);
    await p.locator('[data-wd-act="share"]').click();
    const url = await p.locator('#wd-share').inputValue();
    assert.equal(new URL(url).hash,'#look=fixture-tee.fixture-joggers');
    const guest=await open({href:new URL(url).pathname + new URL(url).hash});
    await patient(guest.page,'طقم اتشارك معاك');
    await patient(guest.page,'تيشيرت باندا قطن');
    assert.equal(await guest.page.getByText('طقم خروجة خاص').count(),0);
    assert.equal(await guest.page.getByRole('button',{name:'احفظ في الدولاب',exact:true}).count(),0);
    await guest.ctx.close();
    const other=await open({identity:{uid:'fixture-bob',email:'bob@example.test'},width:320});
    await patient(other.page,'لسه مفيش أطقم محفوظة.');
    assert.equal(await other.page.locator('section[aria-labelledby="wd-saves"] .wd-card').count(),0);
    assert.equal(await other.page.evaluate(()=>document.documentElement.scrollWidth),320);
    await action('save','fixture-tee',other.page).click();
    await other.page.locator('section[aria-labelledby="wd-saves"] .wd-card').waitFor();
    await other.ctx.close();
    const again=await open({identity:alice,width:1280,href:'/en/wardrobe.html'});
    await patient(again.page,'طقم خروجة خاص');
    await patient(again.page,'Build an outfit');
    const owner={uid:'fixture-owner',email:'dshdljfs@gmail.com',emailVerified:true};
    await env.withSecurityRulesDisabled((c)=>updateDoc(doc(c.firestore(),'pkw_products','fixture-tee'),{price:290}));
    const alert = () => p.locator('section[aria-labelledby="wd-drop"] .wd-card');
    await alert().waitFor();
    assert.match(await alert().innerText(),/٢٩٠/);
    await p.locator('section[aria-labelledby="wd-drop"]').scrollIntoViewIfNeeded();
    await p.screenshot({path:join(shots,'wardrobe-price-drop-360.png')});
    await action('ack','fixture-tee',p).click();
    await alert().waitFor({state:'hidden'});
    await again.page.locator('section[aria-labelledby="wd-drop"] .wd-card').waitFor({state:'hidden'});
    const adm=await open({identity:owner,width:1280,href:'/admin.html#wardrobe'});
    await patient(adm.page,'تيشيرت باندا قطن');
    assert.match(await adm.page.locator('tbody tr').first().innerText(),/٢/);
    assert.equal(await adm.page.getByText('طقم خروجة خاص').count(),0);
    await adm.page.screenshot({path:join(shots,'wardrobe-admin-1280.png')});
    await env.withSecurityRulesDisabled(async(c)=>{
      const current=await getDoc(doc(c.firestore(),'pkw_wardrobe_saves','fixture-alice~fixture-tee'));
      assert.equal(current.data().seenPrice,290);
    });
    try { await p.locator('section[aria-labelledby="wd-saves"]').scrollIntoViewIfNeeded(); await p.screenshot({path:join(shots,'wardrobe-saved-360.png')}); } catch (_) {}
    const withoutWardrobe = readFileSync(join(root,'firestore.rules'),'utf8').replace(/^[ \t]*\/\/ -+ PANDA Smart Wardrobe: start[^\n]*\n[\s\S]*?^[ \t]*\/\/ -+ PANDA Smart Wardrobe: end[^\n]*\n/m, '');
    const old=await initializeTestEnvironment({projectId:project,firestore:{rules:withoutWardrobe}});
    try {
      const before=await open({identity:{uid:'fixture-not-enabled',email:'disabled@example.test'}});
      await patient(before.page,'الدولاب مش متفعّل على السيرفر لسه');
      assert.equal(await before.page.getByRole('button',{name:'احفظ في الدولاب',exact:true}).count(),0);
      await before.page.screenshot({path:join(shots,'wardrobe-before-rules-360.png')});
      await before.ctx.close();
    } finally {await old.cleanup();}
    assert.deepEqual(errors,[]);
    console.log('Browser verified: mobile guest and two accounts, server-backed save and sync, size and outfit creation, public share with private title omitted, live price drop and persisted acknowledgement, owner rankings, 320/360 layout, English desktop, and explicit old-rules fallback.');
  } finally { await browser?.close(); await env.cleanup(); server.close(); }
})().catch((e)=>{console.error(e);process.exitCode=1;});
