import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateMilitaryMortgage as calc, fhaPremiumTerms, fhaFirstYearMonthlyMip } from '../netlify/functions/_share/military-mortgage.js';
import { handler } from '../netlify/functions/mortgage.js';
const fixture = (changes = {}) => ({contract:'military-mortgage-v1',loanType:'VA',homePrice:250000,downPayment:0,interestRate:6.25,termYears:30,creditScore:720,propertyTaxAnnual:3125,insuranceAnnual:1125,hoaMonthly:0,otherOwnershipMonthly:0,pmiMonthly:null,vaFeeStatus:'first',feePayment:'finance',...changes});
const expectedPI = (loan, rate, years) => Math.round((rate === 0 ? loan / (years * 12) : loan * (rate / 1200) / (1 - Math.pow(1 + rate / 1200, -years * 12))) * 100) / 100;
test('known amortization: $300,000 at 6% / 30 years', () => {
  assert.equal(calc(fixture({homePrice:300000,interestRate:6,vaFeeStatus:'exempt'})).monthly.principalInterest,1798.65);
});
test('VA fee table: first/subsequent/exempt and 5%/10% boundaries', () => {
  for (const [status, down, fee] of [['first',0,5375],['subsequent',0,8250],['first',12500,3562.5],['subsequent',12500,3562.5],['first',25000,2812.5],['subsequent',25000,2812.5],['exempt',0,0]]) {
    const r=calc(fixture({vaFeeStatus:status,downPayment:down}));
    assert.equal(r.loan.fee,fee); assert.equal(r.loan.loanAmount,250000-down+fee);
    assert.equal(r.monthly.principalInterest,expectedPI(r.loan.loanAmount,6.25,30));
    assert.equal(r.monthly.mortgageInsurance,0);
  }
  assert.equal(calc(fixture({downPayment:12499.99})).loan.feeRate,.0215);
  assert.equal(calc(fixture({downPayment:24999.99})).loan.feeRate,.015);
});
test('cash fee is counted upfront, not in principal; reserves never enter mortgage arithmetic', () => {
  const r=calc(fixture({feePayment:'cash',emergencyFund:8000}));
  assert.equal(r.loan.loanAmount,250000); assert.equal(r.upfront.knownSubtotal,5375);
  assert.equal(r.monthly.totalHousing,1893.46);
});
test('explicit zero rate and zero taxes/insurance remain zero', () => {
  const r=calc(fixture({interestRate:0,vaFeeStatus:'exempt',propertyTaxAnnual:0,insuranceAnnual:0}));
  assert.equal(r.monthly.totalHousing,694.44);
});
test('100% down keeps ongoing ownership costs for all three programs', () => {
  for (const loanType of ['VA','CONVENTIONAL','FHA']) {
    const r=calc(fixture({loanType,downPayment:250000,hoaMonthly:100,otherOwnershipMonthly:200}));
    assert.equal(r.monthly.totalHousing,654.17); assert.equal(r.loan.fee,0); assert.equal(r.monthly.principalInterest,0);
  }
  const cash=calc(fixture({downPayment:250000,creditScore:500,rateMode:'planning',interestRate:null}));
  assert.equal(cash.monthly.principalInterest,0);assert.equal(cash.monthly.totalHousing,354.17);
});
test('conventional PMI boundary does not round 19.999% up to 20%', () => {
  const almost=calc(fixture({loanType:'CONVENTIONAL',downPayment:49999.99}));
  assert.ok(almost.monthly.mortgageInsurance>0);
  assert.equal(calc(fixture({loanType:'CONVENTIONAL',downPayment:50000})).monthly.mortgageInsurance,0);
});
test('conventional PMI quote including explicit zero wins', () => {
  for(const quote of [0,43.27]) assert.equal(calc(fixture({loanType:'CONVENTIONAL',pmiMonthly:quote})).monthly.mortgageInsurance,quote);
});
test('credit does not invent or replace an entered interest rate', () => {
  for(const score of [580,640,720,850]) assert.equal(calc(fixture({creditScore:score})).monthly.principalInterest,1572.39);
});
test('FHA financed upfront MIP and first-year periodic premium', () => {
  const r=calc(fixture({loanType:'FHA',downPayment:8750}));
  assert.equal(r.loan.baseLoan,241250); assert.equal(r.loan.fee,4221.88); assert.equal(r.loan.loanAmount,245471.88);
  assert.equal(r.monthly.principalInterest,1511.41); assert.equal(r.monthly.mortgageInsurance,109.99);
  assert.equal(r.monthly.totalHousing,1975.57); assert.equal(r.mortgageInsurance.durationYears,30);
});
test('FHA cash upfront MIP changes principal, not the base-loan MIP tier', () => {
  const r=calc(fixture({loanType:'FHA',downPayment:8750,feePayment:'cash'}));
  assert.equal(r.loan.loanAmount,241250); assert.equal(r.upfront.knownSubtotal,12971.88);
  assert.equal(r.monthly.principalInterest,expectedPI(241250,6.25,30));
});
test('FHA table boundaries and durations including high-balance / 15-year cases', () => {
  for (const [base,price,term,rate,duration] of [
    [726200,800000,30,.005,30],[726200.01,800000,30,.007,30],
    [95000,100000,30,.005,30],[95000.01,100000,30,.0055,30],
    [90000,100000,30,.005,11],[90000.01,100000,30,.005,30],
    [90000,100000,15,.0015,11],[90000.01,100000,15,.004,15],
    [780000,1000000,15,.0015,11],[780000.01,1000000,15,.004,11],
    [900000,1000000,15,.004,11],[900000.01,1000000,15,.0065,15],
    [50000,100000,10,.0015,10]]) {
    assert.deepEqual(fhaPremiumTerms(base,price,term),{annualRate:rate,durationYears:duration});
  }
});
test('HUD premium schedule is annual average balance, not original balance times rate', () => {
  // Zero-rate loan: 12 opening balances 120000,119000,...109000 average114500.
  assert.equal(fhaFirstYearMonthlyMip(120000,0,1000,.005,false),47.71);
});
test('invalid input never fabricates a payment; missing differs from zero', () => {
  for(const key of ['homePrice','downPayment','creditScore','interestRate','termYears','propertyTaxAnnual','insuranceAnnual','hoaMonthly','otherOwnershipMonthly']) {
    for(const value of [null,undefined,'',false,NaN,Infinity,-1,'42abc']) assert.throws(()=>calc(fixture({[key]:value})),{code:'INVALID_INPUT'});
  }
  for(const changes of [{downPayment:250001},{homePrice:250000.001},{insuranceAnnual:1125.001},{loanType:'USDA'},{vaFeeStatus:null},{feePayment:null},{termYears:30.5},{creditScore:720.5},{interestRate:31},{loanType:'FHA',downPayment:8749.99}]) assert.throws(()=>calc(fixture(changes)),{code:'INVALID_INPUT'});
});
test('component sum, loan balances and amortization across 90 combinations', () => {
  for(const loanType of ['VA','CONVENTIONAL','FHA']) for(const interestRate of [0,.0001,3,6.375,30]) for(const termYears of [10,15,30]) for(const downPayment of [12500,50000]) {
    const r=calc(fixture({loanType,interestRate,termYears,downPayment,hoaMonthly:42.99,otherOwnershipMonthly:185.37}));
    const m=r.monthly;
    assert.equal(m.totalHousing,Math.round((m.principalInterest+m.propertyTax+m.insurance+m.hoa+m.mortgageInsurance+m.otherOwnership)*100)/100);
    assert.ok(Math.abs(m.principalInterest-expectedPI(r.loan.loanAmount,interestRate,termYears))<=.01);
    assert.equal(r.loan.baseLoan+r.loan.financedFee,r.loan.loanAmount);
  }
});
test('endpoint compatibility, methods, error path, and contract', async () => {
  assert.equal((await handler({httpMethod:'OPTIONS'})).statusCode,204);
  assert.equal((await handler({httpMethod:'DELETE'})).statusCode,405);
  assert.equal((await handler({httpMethod:'POST',body:'{'})).statusCode,400);
  for(const loanType of ['VA','CONVENTIONAL','FHA']) {
    const r=await handler({httpMethod:'POST',body:JSON.stringify(fixture({loanType,downPayment:12500}))});
    assert.equal(r.statusCode,200);assert.equal(JSON.parse(r.body).contract,'military-mortgage-v1');
    assert.equal(r.headers['Access-Control-Allow-Origin'],'*');
  }
  const invalid=await handler({httpMethod:'POST',body:JSON.stringify(fixture({interestRate:null}))});
  assert.equal(invalid.statusCode,400);assert.equal(JSON.parse(invalid.body).field,'interestRate');
  const legacy=await handler({httpMethod:'POST',body:JSON.stringify({price:250000,loanType:'va',interestRate:6.65,propertyTaxPercent:1.25,insurancePercent:.45})});
  assert.equal(legacy.statusCode,200);assert.equal(JSON.parse(legacy.body).monthly.allIn,1993.59);
});
test('visualization amortization uses final financed principal and known analytical total', () => {
  const r=calc(fixture({homePrice:300000,interestRate:6,vaFeeStatus:'exempt'}));
  assert.equal(r.amortization.principal,300000);
  assert.equal(r.amortization.totalInterest,347514.57);
  assert.equal(r.amortization.totalPaymentsPI,647514.57);
  assert.equal(r.amortization.months,360);
  const financed=calc(fixture());
  assert.equal(financed.amortization.principal,255375);
  assert.ok(Math.abs(financed.amortization.totalPaymentsPI - financed.amortization.totalInterest - financed.loan.loanAmount) < .011);
});
test('visualization amortization handles zero interest, cash purchase and fee paid upfront', () => {
  assert.equal(calc(fixture({interestRate:0})).amortization.totalInterest,0);
  assert.equal(calc(fixture({interestRate:0})).amortization.totalPaymentsPI,255375);
  const cash=calc(fixture({downPayment:250000}));
  assert.equal(cash.amortization.principal,0);assert.equal(cash.amortization.totalPaymentsPI,0);
  assert.equal(calc(fixture({feePayment:'cash'})).amortization.principal,250000);
});
test('nonloan costs never inflate principal-and-interest lifetime totals', () => {
  const a=calc(fixture()),b=calc(fixture({propertyTaxAnnual:15000,insuranceAnnual:5000,hoaMonthly:500,otherOwnershipMonthly:700}));
  assert.deepEqual(a.amortization,b.amortization);
  assert.notEqual(a.monthly.totalHousing,b.monthly.totalHousing);
  assert.equal(a.contract,'military-mortgage-v1');
});

test('purchase budget separates financed fees, upfront costs, current cash and monthly costs',()=>{
 const input=fixture({downPayment:12500,closingCosts:4000,prepaidsEscrow:2500,cashAvailable:40000,moveInCosts:1000});
 const r=calc(input),cash=calc({...input,feePayment:'cash'});
 assert.equal(r.upfront.purchaseCash,19000);assert.equal(r.upfront.totalCashNeeded,20000);assert.equal(r.upfront.reservesAfterPurchase,20000);
 assert.equal(cash.upfront.purchaseCash,19000+cash.loan.fee);
 assert.equal(cash.upfront.reservesAfterPurchase,20000-cash.loan.fee);
 assert.equal(r.monthly.totalHousing,calc(fixture({downPayment:12500})).monthly.totalHousing);
 assert.equal(r.upfront.knownSubtotal,12500);
});
test('purchase cash distinguishes unknown, explicit zero, negative reserves and unusable input',()=>{
 const zero=calc(fixture({closingCosts:0,prepaidsEscrow:0,cashAvailable:0,moveInCosts:0}));
 assert.equal(zero.upfront.purchaseCash,0);assert.equal(zero.upfront.reservesAfterPurchase,0);
 const unknown=calc(fixture());assert.equal(unknown.upfront.purchaseCash,null);assert.equal(unknown.upfront.reservesAfterPurchase,null);assert.equal(unknown.upfront.cashPlanStarted,false);
 const partial=calc(fixture({cashAvailable:5000,closingCosts:1000}));assert.equal(partial.upfront.reservesAfterPurchase,null);assert.equal(partial.upfront.cashPlanStarted,true);
 const deficit=calc(fixture({closingCosts:5000,prepaidsEscrow:2000,cashAvailable:6000,moveInCosts:1000}));assert.equal(deficit.upfront.reservesAfterPurchase,-2000);
 for(const key of ['closingCosts','prepaidsEscrow','cashAvailable','moveInCosts'])for(const value of [-1,'100',1.001,Infinity,10000001])assert.throws(()=>calc(fixture({[key]:value})));
});

test('automatic rates reach PCSU payments while lender quotes remain fixed',()=>{
  const plan=changes=>calc(fixture({loanType:'CONVENTIONAL',homePrice:325000,downPayment:19175,rateMode:'planning',interestRate:null,...changes}));
  const low=plan({creditScore:700}),high=plan({creditScore:759});
  assert.ok(low.inputs.interestRate>high.inputs.interestRate);
  assert.ok(low.monthly.principalInterest>high.monthly.principalInterest);
  assert.ok(low.monthly.mortgageInsurance>high.monthly.mortgageInsurance);
  assert.equal(low.pricing.rateSource,'creditLtvPlanning');assert.equal(low.pricing.stale,true);
  const top=plan({creditScore:780});
  for(const creditScore of [790,800,850]) assert.deepEqual(plan({creditScore}).monthly,top.monthly);
  assert.throws(()=>plan({creditScore:860}),{code:'INVALID_INPUT',field:'creditScore'});
  for(const creditScore of [620,700,850]) {
    const quote=plan({creditScore,rateMode:'quote',interestRate:5.875,pmiMonthly:35});
    assert.equal(quote.inputs.interestRate,5.875);assert.equal(quote.monthly.mortgageInsurance,35);
    assert.equal(quote.monthly.principalInterest,expectedPI(305825,5.875,30));
  }
});
test('below 620 routes only conventional automatic estimates to labeled FHA',()=>{
  for(const creditScore of [580,600,619]) {
    const r=calc(fixture({loanType:'CONVENTIONAL',homePrice:325000,downPayment:19175,creditScore,rateMode:'planning',interestRate:null}));
    assert.equal(r.inputs.loanType,'FHA');assert.equal(r.routing.from,'CONVENTIONAL');
    assert.equal(r.inputs.pmiMonthly,null);assert.equal(r.loan.fee,5351.94);
    assert.ok(r.monthly.totalHousing>0);assert.equal(r.pricing.rateSource,'creditLtvPlanning');
    assert.match(r.notes.join(' '),/not an eligibility decision/);
    const assumed=calc(fixture({creditScore,rateMode:'planning',interestRate:null}));
    assert.equal(assumed.inputs.rateMode,'whatIf');assert.equal(assumed.inputs.interestRate,7);
    const va=calc(fixture({creditScore,rateMode:'quote',interestRate:6.25}));
    assert.equal(va.inputs.loanType,'VA');assert.equal(va.routing,null);assert.equal(va.monthly.mortgageInsurance,0);
  }
  const boundary=calc(fixture({loanType:'CONVENTIONAL',downPayment:12500,creditScore:620,rateMode:'planning',interestRate:null}));
  assert.equal(boundary.inputs.loanType,'CONVENTIONAL');assert.equal(boundary.routing,null);
});
test('low-score quoted conventional scenarios need PMI quotes, not generic failures',async()=>{
  const input=fixture({loanType:'CONVENTIONAL',creditScore:619,downPayment:12500});
  const reply=await handler({httpMethod:'POST',body:JSON.stringify(input)});
  assert.equal(reply.statusCode,400);assert.equal(JSON.parse(reply.body).field,'pmiMonthly');
  assert.match(JSON.parse(reply.body).error,/not a loan denial/);
  for(const pmiMonthly of [0,100]) {
    const r=calc({...input,pmiMonthly});assert.equal(r.inputs.loanType,'CONVENTIONAL');assert.equal(r.inputs.interestRate,6.25);
  }
  assert.equal(calc({...input,downPayment:50000}).monthly.mortgageInsurance,0);
});
test('FHA low-score and minimum-down boundaries give specific guidance',()=>{
  for(const creditScore of [500,579]) {
    assert.throws(()=>calc(fixture({loanType:'FHA',creditScore,downPayment:24999.99})),{code:'INVALID_INPUT',field:'downPayment'});
    assert.ok(calc(fixture({loanType:'FHA',creditScore,downPayment:25000})).monthly.totalHousing>0);
  }
  assert.ok(calc(fixture({loanType:'FHA',creditScore:580,downPayment:8750})).monthly.totalHousing>0);
  assert.throws(()=>calc(fixture({loanType:'CONVENTIONAL',creditScore:619,downPayment:0,rateMode:'planning',interestRate:null})),{code:'INVALID_INPUT',field:'downPayment'});
  assert.throws(()=>calc(fixture({creditScore:499})),{code:'INVALID_INPUT',field:'creditScore'});
  for(const termYears of [10,15,20,25,30]) assert.ok(calc(fixture({termYears,rateMode:'planning',interestRate:null})).monthly.totalHousing>0);
});


test('VA below 620 keeps a labeled editable what-if payment without a quote',async()=>{
  const scenario={homePrice:330000,downPayment:20250,rateMode:'planning',interestRate:null};
  for(const creditScore of [500,579,580,599,619]) {
    const input=fixture({...scenario,creditScore}),r=calc(input);
    assert.equal(r.inputs.loanType,'VA');assert.equal(r.inputs.rateMode,'whatIf');
    assert.equal(r.inputs.interestRate,7);assert.equal(r.pricing.defaultWhatIf,true);
    assert.equal(r.pricing.rateSource,'whatIf');assert.equal(r.pricing.calibration,'whatIf');
    assert.equal(r.pricing.activeCreditTier,null);assert.equal(r.pricing.spreadPct,null);
    assert.match(r.pricing.source,/Hypothetical/);assert.match(r.notes.join(' '),/not a lender quote/);
    assert.equal(r.loan.baseLoan,309750);assert.equal(r.loan.fee,4646.25);
    assert.equal(r.monthly.principalInterest,expectedPI(314396.25,7,30));
    assert.equal(r.monthly.mortgageInsurance,0);assert.equal(r.routing,null);
    const response=await handler({httpMethod:'POST',body:JSON.stringify(input)});
    assert.equal(response.statusCode,200);assert.equal(JSON.parse(response.body).inputs.rateMode,'whatIf');
    const restored=calc(r.inputs);assert.equal(restored.inputs.rateMode,'whatIf');assert.deepEqual(restored.monthly,r.monthly);
  }
  let previous=-1;
  for(const interestRate of [0,6.25,7,8]) {
    const r=calc(fixture({...scenario,creditScore:599,rateMode:'whatIf',interestRate}));
    assert.equal(r.pricing.defaultWhatIf,false);assert.equal(r.inputs.interestRate,interestRate);
    assert.equal(r.monthly.principalInterest,expectedPI(r.loan.loanAmount,interestRate,30));
    assert.ok(r.monthly.totalHousing>previous);previous=r.monthly.totalHousing;
    assert.deepEqual(calc({...r.inputs,creditScore:850}).monthly,r.monthly);
  }
  for(const interestRate of [null,-1,31,'7',NaN]) assert.throws(()=>calc(fixture({...scenario,rateMode:'whatIf',interestRate})),{field:'interestRate'});
  const quoted=calc(fixture({...scenario,creditScore:599,rateMode:'quote',interestRate:6.25}));
  assert.equal(quoted.pricing.calibration,'userQuote');assert.equal(quoted.inputs.interestRate,6.25);
  const automatic=calc(fixture({...scenario,creditScore:620}));
  assert.equal(automatic.inputs.rateMode,'planning');assert.equal(automatic.inputs.interestRate,6.975);
  const cash=calc(fixture({...scenario,creditScore:599,downPayment:330000}));
  assert.equal(cash.loan.loanAmount,0);assert.equal(cash.monthly.principalInterest,0);
});
