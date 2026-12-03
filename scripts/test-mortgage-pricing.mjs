import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateMortgageScenario as calc} from '../netlify/functions/_share/mortgage-scenario.js';
import {calculateMortgage, normalizeMortgageInput, monthlyPmiEstimate} from '../netlify/functions/_share/mortgage-engine.js';
import {pricingDetails, RATE_CONFIG, CREDIT_MINIMUMS} from '../netlify/functions/_share/mortgage-pricing.js';
import {borrowingCosts} from '../netlify/functions/_share/mortgage-comparison.js';
import {handler} from '../netlify/functions/mortgage.js';
const fixture = (extra={}) => ({price:400000, downPayment:40000, creditScore:740, loanType:'conventional',
  termYears:30, propertyTaxPercent:1.2, insuranceMonthly:150, hoaMonthly:0, ...extra});
const pi=(loan,rate,years)=>Math.round((rate===0 ? loan/(years*12) : loan*(rate/1200)/(1-Math.pow(1+rate/1200,-years*12)))*100)/100;
test('700 and 759 affect both note rate and PMI; source payment is reproducible',()=>{
  const a=calc(fixture({creditScore:700})), b=calc(fixture({creditScore:759}));
  assert.equal(a.monthly.pmi,195);assert.equal(b.monthly.pmi,135);
  assert.ok(a.mortgage.interestRate>b.mortgage.interestRate);
  assert.equal(b.monthly.pi,pi(360000,6.35,30));
  assert.equal(b.monthly.allIn,b.monthly.pi+400+150+135);
});
test('all 20-point score boundaries and 780+ are distinct; inside a tier is stable',()=>{
  for(const score of CREDIT_MINIMUMS.filter(x=>x>620)) {
    const a=calc(fixture({creditScore:score-1})), b=calc(fixture({creditScore:score}));
    assert.ok(b.monthly.pmi<a.monthly.pmi,String(score));
    assert.ok(b.mortgage.interestRate<a.mortgage.interestRate,String(score));
    assert.equal(b.monthly.allIn,calc(fixture({creditScore:Math.min(score+19,850)})).monthly.allIn);
  }
  assert.equal(calc(fixture({creditScore:780})).monthly.allIn,calc(fixture({creditScore:850})).monthly.allIn);
});
test('PMI LTV boundaries use exact money ratios: 80/85/90/95/97',()=>{
  for(const [ltv,expected] of [[80,0],[85,.25],[90,.45],[95,.70],[97,.90]]) {
    const down=400000*(1-ltv/100);
    const r=calc(fixture({downPayment:Math.round(down*100)/100}));
    if(ltv===80) assert.equal(r.monthly.pmi,0);
    else assert.ok(Math.abs(r.mortgageInsurance.annualRatePct-expected)<1e-10);
    if(ltv<97) assert.ok(calc(fixture({downPayment:Math.round(down*100)/100-.01})).monthly.pmi>r.monthly.pmi);
  }
});
test('LTV rate spread is non-linear and LLPA price points never directly become rate points',()=>{
  const a=calc(fixture({downPayment:60000})), b=calc(fixture({downPayment:20000}));
  assert.equal(a.pricing.llpa.priceAdjustmentPct,1);
  assert.equal(b.pricing.llpa.priceAdjustmentPct,.625);
  assert.equal(a.mortgage.interestRate,6.475);
  assert.equal(b.mortgage.interestRate,6.35);
  assert.ok(a.mortgage.interestRate>b.mortgage.interestRate);
  assert.equal(a.upfrontKnown.total,60000);
});
test('quoted rate/PMI and explicit zero override estimates without losing precision',()=>{
  for(const score of [610,700,759,800]) {
    const r=calc(fixture({creditScore:score,interestRate:6.125,pmiMonthly:42.17}));
    assert.equal(r.mortgage.interestRate,6.125);assert.equal(r.aprSource,'override');assert.equal(r.monthly.pmi,42.17);
    assert.equal(r.monthly.pi,pi(360000,6.125,30));
  }
  const z=calc(fixture({interestRate:0,pmiMonthly:0}));assert.equal(z.monthly.pi,1000);assert.equal(z.monthly.pmi,0);
});
test('missing credit remains null; unpriceable cases ask for quotes, not a denial',()=>{
  assert.equal(normalizeMortgageInput(fixture({creditScore:null})).creditScore,null);
  assert.throws(()=>calc(fixture({creditScore:null})),/quote/);
  assert.throws(()=>calc(fixture({creditScore:610})),/not an automatic denial/);
  assert.throws(()=>calc(fixture({creditScore:null,interestRate:6})),/PMI quote/);
  const r=calc(fixture({creditScore:null,interestRate:6,pmiMonthly:0}));
  assert.equal(r.mortgage.creditScore,null);assert.match(r.meta.warnings.join(' '),/No score of 720/);
  assert.ok(calc(fixture({creditScore:610,interestRate:6,pmiMonthly:100})).monthly.allIn>0);
});
test('program/term bases are independently configurable; undated/stale data is disclosed',()=>{
  const input={...normalizeMortgageInput(fixture()),ltvPercent:90};
  assert.equal(pricingDetails(input).stale,true);
  const old=RATE_CONFIG.baseRates.conventional[30];
  try {
    RATE_CONFIG.baseRates.conventional[30]=6.5;
    assert.equal(pricingDetails(input).noteRate,6.75);
    assert.equal(pricingDetails({...input,loanType:'va'}).baseRate,6.1);
    assert.equal(pricingDetails({...input,termYears:15}).baseRate,6.1);
  } finally {RATE_CONFIG.baseRates.conventional[30]=old;}
  const date=RATE_CONFIG.asOf;
  try {RATE_CONFIG.asOf='2026-12-01';assert.equal(pricingDetails(input,new Date('2026-12-03')).stale,false);assert.equal(pricingDetails(input,new Date('2026-12-10')).stale,true);}
  finally {RATE_CONFIG.asOf=date;}
});
test('appraisal affects pricing, PMI and its termination; higher appraisal never lowers purchase LTV',()=>{
  const a=calc(fixture({downPayment:80000})), b=calc(fixture({downPayment:80000,appraisalValue:350000}));
  assert.equal(a.monthly.pmi,0);assert.ok(b.monthly.pmi>0);assert.equal(b.mortgage.originalValue,350000);
  assert.equal(calc(fixture({appraisalValue:500000})).mortgage.ltvPercent,90);
});
test('FHA reuses HUD premiums with financed/cash upfront fees and correct annual duration',()=>{
  const options={price:250000,downPayment:8750,loanType:'fha',interestRate:6.25};
  const a=calc(fixture(options)), b=calc(fixture({...options,financeUpfrontMip:false}));
  assert.equal(a.upfrontMip,4221.88);assert.equal(a.mortgage.loanAmount,245471.88);
  assert.equal(a.monthly.pi,1511.41);assert.equal(a.monthly.pmi,109.99);assert.equal(a.totals.pmiMonths,360);
  assert.equal(b.mortgage.loanAmount,241250);assert.equal(b.upfrontKnown.total,12971.88);
  assert.ok(a.mortgageInsurance.schedule[12]<a.mortgageInsurance.schedule[0]);
  const c=calc(fixture({loanType:'fha',downPayment:40000,interestRate:6.25}));
  assert.equal(c.totals.pmiMonths,132);assert.equal(c.mortgageInsurance.schedule[132],0);
  assert.ok(Math.abs(c.totals.pmiTotal-c.mortgageInsurance.schedule.reduce((sum,x)=>sum+x,0))<.011);
  assert.equal(c.pricing.llpa,null);
});
test('FHA score/down payment rules, MIP threshold and 15-year boundary',()=>{
  assert.throws(()=>calc(fixture({loanType:'fha',creditScore:499,interestRate:6})),/minimum of 500/);
  assert.throws(()=>calc(fixture({loanType:'fha',creditScore:579,downPayment:14000,interestRate:6})),/90%/);
  assert.ok(calc(fixture({loanType:'fha',creditScore:500,downPayment:40000,interestRate:6})).monthly.pmi>0);
  assert.ok(calc(fixture({loanType:'fha',creditScore:580,downPayment:14000})).monthly.pmi>0);
  assert.throws(()=>calc(fixture({loanType:'fha',downPayment:13999.99})),/96.5%/);
  assert.equal(calc(fixture({loanType:'fha',termYears:15})).mortgageInsurance.annualRatePct,.15);
  assert.equal(calc(fixture({loanType:'fha',price:800000,downPayment:73800})).mortgageInsurance.annualRatePct,.5);
  assert.ok(Math.abs(calc(fixture({loanType:'fha',price:800000,downPayment:73799.99})).mortgageInsurance.annualRatePct-.7)<1e-10);
  assert.throws(()=>calc(fixture({loanType:'fha',occupancy:'investment',interestRate:6})),/primary residence/);
});
test('LLPA waivers are explicit assumptions; 15-year base-grid exclusion does not change PMI',()=>{
  for(const extra of [{conventionalProgram:'homeReady'},{firstTimeBuyer:true,incomeAmiPercent:100},{firstTimeBuyer:true,highCostArea:true,incomeAmiPercent:120}]) {
    const r=calc(fixture(extra));assert.equal(r.pricing.llpa.priceAdjustmentPct,0);assert.equal(r.pricing.llpa.waiverAssumed,true);assert.match(r.meta.warnings.join(' '),/program-specific quotes/);
  }
  assert.equal(calc(fixture({firstTimeBuyer:true,incomeAmiPercent:100.01})).pricing.llpa.waiverAssumed,false);
  assert.equal(calc(fixture({termYears:15})).pricing.llpa.priceAdjustmentPct,0);
});
test('quotes stay with selected program; comparisons are additive and never switch loans',()=>{
  const r=calc(fixture({interestRate:4.125,pmiMonthly:17,includeComparisons:true,ownershipYears:7}));
  assert.equal(r.mortgage.loanType,'conventional');assert.equal(r.comparison.scenarios.length,2);
  assert.equal(r.comparison.scenarios[0].noteRate,4.125);assert.equal(r.comparison.scenarios[0].mortgageInsurance,17);
  assert.notEqual(r.comparison.scenarios[1].noteRate,4.125);
  assert.deepEqual(r.comparison.scenarios[0].horizons.map(x=>x.years),[3,5,7]);
  const lowDown=calc(fixture({downPayment:12000,includeComparisons:true}));
  assert.equal(lowDown.comparison.scenarios[1].available,false);
});
test('horizon costs count upfront fees once; no principal or escrow masquerades as interest',()=>{
  const r=calc(fixture({loanType:'fha',interestRate:0,closingCosts:2000,prepaidsEscrow:1000}));
  const costs=borrowingCosts(r,3);
  assert.equal(costs.interest,0);assert.equal(costs.loanFees,6300);
  assert.equal(costs.total,Math.round((r.mortgageInsurance.schedule.slice(0,36).reduce((sum,x)=>sum+x,0)+6300)*100)/100);
  assert.equal(r.upfrontKnown.cashToClose,43000);assert.equal(r.upfrontKnown.total,40000);
  assert.equal(calc(fixture()).upfrontKnown.cashToClose,null);
});
test('VA fee overlay, no PMI, program pricing and budget contracts survive',()=>{
  const r=calc(fixture({loanType:'va',downPayment:0,interestRate:6.25,priorUse:'first_use',fundingFeeExempt:false,financeFundingFee:true,takeHomeMonthly:6000,otherExpensesMonthly:2000,includeComparisons:true}));
  assert.equal(r.vaFundingFee,8600);assert.equal(r.mortgage.loanAmount,408600);assert.equal(r.monthly.pmi,0);assert.equal(r.pricing.llpa,null);
  assert.equal(r.monthly.pi,pi(408600,6.25,30));assert.equal(r.meta.calculationContract,'mortgage-v2');
  assert.equal(r.budget.remainder,Math.round((4000-r.monthly.allIn)*100)/100);
  assert.equal(r.comparison.scenarios.length,3);
});
test('cash purchase and quoted unusual term remain computable without invented credit',()=>{
  for(const loanType of ['conventional','fha','va']) {
    const r=calc(fixture({loanType,downPayment:400000,creditScore:null}));
    assert.equal(r.monthly.pi,0);assert.equal(r.monthly.pmi,0);assert.equal(r.monthly.allIn,550);
  }
  assert.ok(calc(fixture({termYears:25,interestRate:6})).monthly.pi>0);
});
test('all score/LTV/term combinations have finite payments, monotone MI and reconciled sums',()=>{
  for(const creditScore of CREDIT_MINIMUMS) for(const ltv of [60,70,75,80,85,90,95,97]) for(const termYears of [10,15,20,30]) {
    const r=calc(fixture({creditScore,termYears,downPayment:Math.round(400000*(1-ltv/100))}));
    assert.ok(Number.isFinite(r.monthly.allIn));
    assert.equal(r.monthly.allIn,Math.round((r.monthly.pi+r.monthly.tax+r.monthly.insurance+r.monthly.hoa+r.monthly.pmi)*100)/100);
    assert.ok(Math.abs(r.totals.scheduledHousingPayments-r.totals.principalInterestTotal-r.totals.propertyTaxTotal-r.totals.insuranceTotal-r.totals.pmiTotal)<.02);
  }
});
test('endpoint rejects malformed new fields and preserves error/method/response contracts',async()=>{
  for(const extra of [{ownershipYears:0},{appraisalValue:0},{countyLoanLimit:-1},{incomeAmiPercent:true},{financeUpfrontMip:'false'},{includeComparisons:'yes'},{occupancy:'other'},{propertyType:'castle'},{closingCosts:-1}]) {
    const response=await handler({httpMethod:'POST',body:JSON.stringify(fixture(extra))});assert.equal(response.statusCode,400,JSON.stringify(extra));
  }
  for(const loanType of ['conventional','fha','va']) {
    const response=await handler({httpMethod:'POST',body:JSON.stringify(fixture({loanType,interestRate:6.125,includeComparisons:true}))});
    assert.equal(response.statusCode,200);const r=JSON.parse(response.body);
    assert.equal(r.meta.calculationContract,'mortgage-v2');assert.equal(r.interestRate,6.125);assert.ok(r.pricing.version);assert.ok(r.comparison);
  }
  assert.equal((await handler({httpMethod:'POST',body:'null'})).statusCode,400);
  assert.equal((await handler({httpMethod:'OPTIONS'})).statusCode,204);
  assert.equal((await handler({httpMethod:'DELETE'})).statusCode,405);
});

test('nonstandard collateral needs both quotes and cannot assume an owner-occupied waiver',()=>{
  assert.throws(()=>calc(fixture({propertyType:'condo',interestRate:6})),/PMI quote/);
  const r=calc(fixture({occupancy:'investment',conventionalProgram:'homeReady',interestRate:6,pmiMonthly:80}));
  assert.equal(r.pricing.llpa.waiverAssumed,false);
  assert.equal(r.pricing.source,'User-entered note-rate quote');
});

test('VA table has bounded program-specific tiers and never clamps scores below 620',()=>{
  for(const creditScore of [500,579,600,619]) {
    assert.throws(()=>calc(fixture({loanType:'va',creditScore})),{statusCode:400,field:'interestRate',action:'enterLenderRate'});
    const quoted=calc(fixture({loanType:'va',creditScore,interestRate:6.375}));
    assert.equal(quoted.interestRate,6.375);assert.equal(quoted.pricing.activeCreditTier,null);
    assert.equal(quoted.pricing.calibration,'userQuote');assert.equal(quoted.monthly.pmi,0);
  }
  for(const [creditScore,tier,rate] of [[620,'620–639',6.975],[639,'620–639',6.975],[640,'640–659',6.85],[659,'640–659',6.85],[660,'660–679',6.725],[740,'740–759',6.225],[759,'740–759',6.225],[760,'760–850',6.1],[780,'760–850',6.1],[850,'760–850',6.1]]) {
    const r=calc(fixture({loanType:'va',creditScore}));
    assert.equal(r.interestRate,rate);assert.equal(r.pricing.creditTier,tier);
    assert.equal(r.pricing.calibration,'illustrative');assert.equal(r.pricing.sourceUrl,null);
    assert.equal(r.pricing.asOf,null);assert.equal(r.pricing.stale,true);
    assert.equal(r.pricing.pointsAssumed,null);assert.equal(r.pricing.llpa,null);
    assert.match(r.pricing.reference,/760–850/);
  }
});
test('standalone VA retains quote requirement while military provides labeled what-if payment',async()=>{
  const legacy={loanType:'va',price:330000,downPayment:20250,creditScore:500};
  const military={contract:'military-mortgage-v1',loanType:'VA',homePrice:330000,downPayment:20250,creditScore:500,interestRate:null,rateMode:'planning',termYears:30,propertyTaxAnnual:3125,insuranceAnnual:1125,hoaMonthly:0,otherOwnershipMonthly:0,vaFeeStatus:'first',feePayment:'finance'};
  for(const body of [legacy]) {
    const res=await handler({httpMethod:'POST',body:JSON.stringify(body)});const d=JSON.parse(res.body);
    assert.equal(res.statusCode,400);assert.equal(d.action,'enterLenderRate');assert.equal(d.field,'interestRate');
    assert.match(d.error,/not a loan denial/);assert.equal(d.monthly,undefined);
  }
  const reply=await handler({httpMethod:'POST',body:JSON.stringify(military)});
  const result=JSON.parse(reply.body);assert.equal(reply.statusCode,200);
  assert.equal(result.pricing.rateSource,'whatIf');assert.equal(result.inputs.interestRate,7);
  assert.ok(result.monthly.totalHousing>0);
});
