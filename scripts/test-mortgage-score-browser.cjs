// PCSU shared client, actual handler, and older installed inline markup.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs = require('node:fs');
const base = process.env.MORTGAGE_PREVIEW_URL || 'http://127.0.0.1:8156';
let browser;
(async()=>{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
  let checks=0;const errors=[],samples=[];
  for(const path of ['/Military-Mortgage/','/Civilian-Mortgage/','/Military-Mortgage/inline-preview.html']) {
    const page=await browser.newPage({viewport:{width:1180,height:1000}});
    page.on('pageerror',e=>errors.push(e.message));
    // Simulate the older copied Webflow HTML loading the new hosted script.
    if(path.includes('inline-preview')) await page.route('**/inline-preview.html',async route=>{
      const response=await route.fetch();let html=await response.text();
      html=html.replace(/<div><label class="fi-label" for="fi-rate-mode">[\s\S]*?<\/div>/,'');
      html=html.replace('placeholder="Calculated from credit and LTV"','value="6.10"');
      await route.fulfill({response,body:html});
    });
    const ready=()=>page.waitForSelector('#pcsu-financial-input-panel[data-state="ready"]');
    const state=()=>page.evaluate(()=>window.PCSUnitedMilitaryMortgage.getInputs());
    const set=async value=>{await page.evaluate(v=>window.PCSUnitedMilitaryMortgage.setInputs(v),value);await ready();return state();};
    await page.goto(base+path);await ready();
    assert.equal((await state()).rateMode,'planning');checks++;
    const start={loanType:'CONVENTIONAL',homePrice:325000,downPayment:19175,interestRate:null,creditScore:780,termYears:30,pmiMonthly:null};
    const top=await set(start);
    for(const creditScore of [790,850]) {
      const s=await set({creditScore});assert.equal(s.totalMonthlyHousingCost,top.totalMonthlyHousingCost);checks++;
      assert.match(await page.locator('#fi-credit-help').textContent(),/top pricing tier/);checks++;
    }
    const lower=await set({creditScore:700});const better=await set({creditScore:759});
    assert.ok(lower.interestRate>better.interestRate);assert.ok(lower.totalMonthlyHousingCost>better.totalMonthlyHousingCost);checks+=2;
    await page.evaluate(()=>window.PCSUnitedMilitaryMortgage.setInputs({creditScore:860}));
    assert.equal((await state()).status,'invalid');assert.equal((await state()).mortgageEstimate,null);
    assert.match(await page.locator('#fi-total-cost-source').textContent(),/500 to 850/);checks+=3;
    const low=await set({creditScore:619});
    assert.equal(low.loanType,'FHA');assert.equal(low.mortgageEstimate.inputs.loanType,'FHA');
    assert.equal(low.interestRate,low.mortgageEstimate.pricing.noteRate);checks+=3;
    assert.equal(await page.locator('#fi-loan-type').inputValue(),'FHA');
    assert.match(await page.locator('#fi-routing-note').textContent(),/not an eligibility decision/);
    assert.match(await page.locator('#fi-total-cost-source').textContent(),/Poor credit score.*Planning estimate/);checks+=3;
    for(const creditScore of [580,600]) assert.ok((await set({...start,creditScore})).totalMonthlyHousingCost>0);
    checks+=2;
    const quoted=await set({...start,interestRate:5.875,pmiMonthly:50,creditScore:619});
    assert.equal(quoted.loanType,'CONVENTIONAL');assert.equal(quoted.interestRate,5.875);checks+=2;
    const higherQuote=await set({creditScore:850});
    assert.equal(higherQuote.totalMonthlyHousingCost,quoted.totalMonthlyHousingCost);checks++;
    await page.evaluate(()=>window.PCSUnitedMilitaryMortgage.setInputs({creditScore:619,pmiMonthly:null}));
    await page.waitForSelector('#pcsu-financial-input-panel[data-state="invalid"]');
    assert.match(await page.locator('#fi-total-cost-source').textContent(),/lender quote/);checks++;
    // Validation opens Summary; recover directly beside the PMI quote field.
    await page.locator('#fi-estimate-fha-summary').click();await ready();assert.equal((await state()).loanType,'FHA');checks++;
    const five=await set({creditScore:500,downPayment:32500});assert.ok(five.totalMonthlyHousingCost>0);checks++;
    await page.evaluate(()=>window.PCSUnitedMilitaryMortgage.setInputs({creditScore:579,downPayment:19175}));
    await page.waitForSelector('#pcsu-financial-input-panel[data-state="invalid"]');
    assert.match(await page.locator('#fi-total-cost-source').textContent(),/10% down/);checks++;
    if(!path.includes('Civilian')) {
      for (const creditScore of [500,599,619]) {
        const assumed=await set({loanType:'VA',creditScore,downPayment:0,interestRate:null});
        assert.equal(assumed.loanType,'VA');assert.equal(assumed.rateMode,'whatIf');checks+=2;
        assert.equal(assumed.interestRate,7);assert.ok(assumed.totalMonthlyHousingCost>0);checks+=2;
        assert.equal(assumed.mortgageEstimate.pricing.rateSource,'whatIf');checks++;
        assert.match(await page.locator('#fi-total-cost-source').textContent(),/Poor credit score.*What-if estimate only.*lender quote is needed/);checks++;
        assert.match(await page.locator('#fi-rate-label').textContent(),/What-if rate: 7.00%/);checks++;
        assert.equal(await page.locator('#fi-rate-mode').inputValue(),'planning');checks++;
      }
      const initialAssumption=await state();
      await page.evaluate(()=>window.PCSUnitedMortgageViews.setView('calculator'));
      await page.locator('#fi-adjust-what-if').click();await ready();
      assert.equal(await page.locator('#fi-rate-mode').inputValue(),'whatIf');checks++;
      assert.equal(await page.locator('#fi-interest-rate').inputValue(),'7');checks++;
      await page.locator('#fi-interest-rate').fill('8');await ready();
      const changed=await state();
      assert.equal(changed.rateMode,'whatIf');assert.equal(changed.interestRate,8);checks+=2;
      assert.ok(changed.totalMonthlyHousingCost>initialAssumption.totalMonthlyHousingCost);checks++;
      assert.match(await page.locator('#fi-assumptions-summary').textContent(),/What-if interest assumption/);checks++;
      assert.equal((await set({creditScore:850})).interestRate,8);checks++;
      const zero=await set({creditScore:599,rateMode:'whatIf',interestRate:0});
      assert.equal(zero.mortgageEstimate.monthly.principalInterest,Math.round(zero.mortgageEstimate.loan.loanAmount/360*100)/100);checks++;
      // Quotes require a fresh entry: do not silently relabel the assumption as a quote.
      await page.locator('#fi-rate-mode').selectOption('quote');
      await page.waitForSelector('#pcsu-financial-input-panel[data-state="invalid"]');
      assert.equal(await page.locator('#fi-interest-rate').inputValue(),'');checks++;
      await page.locator('#fi-interest-rate').fill('6.25');await ready();
      const va=await state();
      assert.equal(va.loanType,'VA');assert.equal(va.rateMode,'quote');assert.equal(va.mortgageEstimate.monthly.mortgageInsurance,0);checks+=3;
      for(const creditScore of [500,580,619]) {
        const s=await set({creditScore});assert.equal(s.interestRate,6.25);assert.equal(s.totalMonthlyHousingCost,va.totalMonthlyHousingCost);checks+=2;
      }
      // Auto fallback stays in automatic UI mode, so 620 restores tier pricing.
      await set({creditScore:599,interestRate:null});
      const restored=await set({creditScore:620});
      assert.equal(restored.rateMode,'planning');assert.equal(restored.interestRate,6.975);checks+=2;
      for(const [creditScore,tier] of [[620,'620–639'],[659,'640–659'],[660,'660–679'],[759,'740–759'],[762,'760–850'],[800,'760–850']]) {
        const s=await set({creditScore,interestRate:null});
        assert.equal(s.mortgageEstimate.pricing.creditTier,tier);assert.match(await page.locator('#fi-credit-help').textContent(),new RegExp(tier));checks+=2;
      }
    }
    const final=await set({...start,loanType:path.includes('Civilian')?'CONVENTIONAL':'VA',creditScore:599});
    for(const width of [1180,768,390,320]) {
      await page.setViewportSize({width,height:900});
      for(const view of ['calculator','visualization','summary']) {
        await page.evaluate(v=>window.PCSUnitedMortgageViews.setView(v),view);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,`${path} ${width} ${view} overflow`);checks++;
      }
    }
    samples.push({path,top:top.totalMonthlyHousingCost,score700:lower.totalMonthlyHousingCost,score759:better.totalMonthlyHousingCost,score619:final.totalMonthlyHousingCost,program:final.loanType});
    if(process.env.MORTGAGE_SCREENSHOTS && path==='/Military-Mortgage/') {
      fs.mkdirSync(process.env.MORTGAGE_SCREENSHOTS,{recursive:true});
      await page.evaluate(()=>window.PCSUnitedMortgageViews.setView('calculator'));
      await page.screenshot({path:process.env.MORTGAGE_SCREENSHOTS+'/score619-phone.png',fullPage:true});
    }
    await page.close();
  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({checks,errors,samples},null,2));await browser.close();
})().catch(async error=>{console.error(error);await browser?.close();process.exitCode=1;});
