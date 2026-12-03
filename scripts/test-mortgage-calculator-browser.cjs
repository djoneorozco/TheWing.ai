// Run with Playwright available in NODE_PATH; uses the real local handler.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
let browser, server;
(async()=>{
  const {handler}=await import('../netlify/functions/mortgage.js');
  const root=path.join(__dirname,'..');
  server=http.createServer(async(req,res)=>{
    const pathname=new URL(req.url,'http://localhost').pathname;
    if(pathname==='/api/mortgage') {
      let body='';for await(const chunk of req)body+=chunk;
      const r=await handler({httpMethod:req.method,body});res.writeHead(r.statusCode,r.headers);res.end(r.body);return;
    }
    const allowed=['/Mortgage-Calculator/index.html','/Mortgage-Calculator/mortgage.js','/Mortgage-Calculator/mortgage.css','/public/ask-amy/tor-calculator-bridge.js'];
    if(!allowed.includes(pathname)){res.writeHead(404);res.end();return;}
    let content=await fs.readFile(path.join(root,pathname),'utf8');
    if(pathname.endsWith('.html')) content=content.replace('https://thewing.netlify.app/api','/api');
    res.writeHead(200,{'Content-Type':pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':'text/html'});res.end(content);
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/Mortgage-Calculator/index.html`);
  const ready=()=>page.waitForFunction(()=>window.PCSU_MORTGAGE_HEALTH?.state.mortgage!==null);
  const state=()=>page.evaluate(()=>window.PCSU_MORTGAGE_HEALTH.state.mortgage);
  const set=async(values)=>{await page.evaluate(values=>{for(const [id,value] of Object.entries(values))document.getElementById(id).value=String(value);document.getElementById('homePrice').dispatchEvent(new Event('input',{bubbles:true}));},values);await ready();};
  await page.selectOption('#loanType','conventional');
  await set({homePrice:400000,downPayment:40000,creditScore:700,taxRate:1.2,insuranceMonthly:150,hoaMonthly:0});
  const a=await state();assert.equal(a.monthly.pmi,195);
  assert.equal(await page.locator('#comparisonCards article').count(),2);
  await page.fill('#creditScore','759');await ready();const b=await state();assert.equal(b.monthly.pmi,135);assert.ok(b.monthly.pi<a.monthly.pi);
  assert.match(await page.locator('#pricingDetails').innerText(),/740–759/);
  assert.match(await page.locator('#pricingDetails').innerText(),/undated or stale/);
  await page.fill('#interestRate','6.125');await ready();
  await page.fill('#creditScore','700');await ready();assert.equal((await state()).mortgage.interestRate,6.125);
  assert.match(await page.locator('#pricingDetails').innerText(),/Using your quoted/);
  await page.fill('#pmiMonthly','0');await ready();assert.equal((await state()).monthly.pmi,0);
  await page.selectOption('#loanType','fha');await ready();
  assert.equal(await page.inputValue('#interestRate'),'');assert.equal(await page.inputValue('#pmiMonthly'),'');
  assert.equal(await page.locator('#pmiMonthly').isDisabled(),true);
  assert.equal(await page.locator('#fhaOptions').isVisible(),true);
  assert.equal((await state()).upfrontMip,6300);assert.equal((await state()).mortgage.loanAmount,366300);
  await page.selectOption('#financeUpfrontMip','upfront');await ready();assert.equal((await state()).mortgage.loanAmount,360000);
  await page.locator('.pricing-inputs summary').click();
  await page.fill('#closingCosts','2000');await page.fill('#prepaidsEscrow','1000');await ready();assert.equal((await state()).upfrontKnown.cashToClose,49300);
  await page.selectOption('#ownershipYears','7');await ready();assert.deepEqual((await state()).comparison.scenarios[1].horizons.map(x=>x.years),[3,5,7]);
  await page.selectOption('#loanType','conventional');await ready();
  await page.fill('#interestRate','6.125');await page.fill('#pmiMonthly','100');await page.fill('#creditScore','610');await ready();assert.equal((await state()).mortgage.creditScore,610);
  await page.fill('#interestRate','');await page.waitForFunction(()=>document.getElementById('statusText').textContent==='Estimate unavailable');
  assert.equal(await state(),null);assert.equal(await page.locator('#loanComparison').isHidden(),true);
  assert.match(await page.locator('#errorBox').innerText(),/not an automatic denial/);
  await page.selectOption('#loanType','fha');await ready();assert.equal((await state()).mortgage.loanType,'fha');
  await page.selectOption('#loanType','va');await page.selectOption('#fundingFeeExempt','yes');
  await page.waitForFunction(()=>document.getElementById('statusText').textContent==='Estimate unavailable');
  assert.match(await page.locator('#errorBox').innerText(),/lender-specific interest-rate quote/);
  assert.equal(await state(),null);
  await page.fill('#interestRate','6.25');await ready();
  assert.equal((await state()).monthly.pmi,0);assert.equal((await state()).pricing.llpa,null);
  await page.selectOption('#loanType','conventional');await page.fill('#creditScore','759');await ready();
  const shots=process.env.MORTGAGE_SCREENSHOTS||path.join(root,'../mortgage-review/screenshots');await fs.mkdir(shots,{recursive:true});
  await page.locator('.pricing-inputs summary').click();
  await page.locator('#loanComparison').screenshot({path:path.join(shots,'comparison-desktop.png')});
  for(const width of [1440,768,390,320]) {
    await page.setViewportSize({width,height:1000});
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
    if(overflow) console.log(await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>({tag:e.tagName,id:e.id,cls:e.className,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right})).slice(0,20)));
    assert.equal(overflow,false,`Overflow at ${width}`);
  }
  await page.setViewportSize({width:390,height:844});await page.locator('#loanComparison').screenshot({path:path.join(shots,'comparison-phone.png')});
  // API failure must clear old prices/comparison, then recover after retry.
  await page.route('**/api/mortgage',route=>route.fulfill({status:503,json:{ok:false,error:'Service unavailable'}}));
  await page.fill('#creditScore','760');await page.waitForFunction(()=>document.getElementById('statusText').textContent==='Estimate unavailable');
  assert.equal(await state(),null);assert.equal(await page.locator('#loanComparison').isHidden(),true);
  await page.unroute('**/api/mortgage');await page.click('#btn-calc');await ready();
  await page.click('#btn-clear');assert.equal(await state(),null);assert.equal(await page.locator('#loanComparison').isHidden(),true);
  assert.deepEqual(errors,[]);console.log('Mortgage Calculator browser checks passed: credit/LTV pricing, overrides, FHA/VA, comparison, errors, reset and 4 viewport widths.');
  await browser.close();await new Promise(r=>server.close(r));
})().catch(async e=>{console.error(e);await browser?.close();server?.close();process.exitCode=1;});
