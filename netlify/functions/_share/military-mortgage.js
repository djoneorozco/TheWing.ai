// Fixed-rate purchase scenarios for the Military-Mortgage client.
// Existing VA/conventional calculations remain in mortgage-scenario/official-va.
// Rates are percentage points (6.25 means 6.25%); money is USD.
import { calculateMortgageScenario } from './mortgage-scenario.js';
import { monthlyPrincipalInterest, monthlyPmiEstimate, amortizationTotals, round2 } from './mortgage-engine.js';
import { pricingDetails } from './mortgage-pricing.js';
import { VA_WHAT_IF_RATE } from './va-mortgage-pricing.js';

export const MILITARY_MORTGAGE_CONTRACT = 'military-mortgage-v1';
// Verified against HUD Handbook 4000.1, revised 2026-08-12, printed page 1749.
const FHA_SOURCE = 'https://www.hud.gov/sites/dfiles/OCHCO/documents/2023-05hsgml.pdf';
const VA_SOURCE = 'https://www.va.gov/housing-assistance/home-loans/funding-fee-and-closing-costs/';
import { FHA_UPFRONT_RATE, fhaPremiumTerms, fhaFirstYearMonthlyMip } from './fha-mortgage-insurance.js';
export { fhaPremiumTerms, fhaFirstYearMonthlyMip } from './fha-mortgage-insurance.js';

function invalid(field, message) {
  throw Object.assign(new Error(message), { code: 'INVALID_INPUT', field });
}
function number(body, key, min, max, optional = false) {
  const value = body[key];
  if (optional && (value === null || value === undefined || value === '')) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    invalid(key, `${key} must be a number from ${min} to ${max}.`);
  }
  if (['homePrice','downPayment','propertyTaxAnnual','insuranceAnnual','hoaMonthly','otherOwnershipMonthly','pmiMonthly','closingCosts','prepaidsEscrow','cashAvailable','moveInCosts'].includes(key) && Math.abs(value - round2(value)) > 1e-7) {
    invalid(key, `${key} must use dollars and cents (at most two decimal places).`);
  }
  return value;
}
function choice(body, key, values) {
  if (!values.includes(body[key])) invalid(key, `Choose a valid ${key}.`);
  return body[key];
}

export function calculateMilitaryMortgage(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalid('request', 'Enter a mortgage scenario.');
  let loanType = choice(body, 'loanType', ['VA', 'CONVENTIONAL', 'FHA']);
  // Existing API clients keep their explicit-rate contract. New UI opts in.
  let rateMode = body.rateMode === undefined ? 'quote' : choice(body, 'rateMode', ['planning', 'quote', 'whatIf']);
  const homePrice = number(body, 'homePrice', 1, 10000000);
  const downPayment = number(body, 'downPayment', 0, homePrice);
  let interestRate = number(body, 'interestRate', 0, 30, rateMode === 'planning');
  // Four decimal places covers mortgage quotes and avoids numerical noise near zero.
  if (interestRate > 0 && interestRate < 0.0001) invalid('interestRate', 'Use 0% or an interest rate of at least 0.0001%.');
  const termYears = number(body, 'termYears', 1, 30);
  const creditScore = number(body, 'creditScore', 500, 850);
  if (!Number.isInteger(termYears)) invalid('termYears', 'Loan term must be a whole number of years.');
  if (!Number.isInteger(creditScore)) invalid('creditScore', 'Credit score must be a whole number.');
  const propertyTaxAnnual = number(body, 'propertyTaxAnnual', 0, 1000000);
  const insuranceAnnual = number(body, 'insuranceAnnual', 0, 1000000);
  const hoaMonthly = number(body, 'hoaMonthly', 0, 100000);
  const otherOwnershipMonthly = number(body, 'otherOwnershipMonthly', 0, 100000);
  const pmiMonthly = number(body, 'pmiMonthly', 0, 100000, true);
  let routing = null;
  if (loanType === 'CONVENTIONAL' && creditScore < 620 && rateMode === 'planning') {
    loanType = 'FHA';
    routing = { from: 'CONVENTIONAL', to: 'FHA', reason: 'Showing an FHA planning estimate because conventional pricing below 620 needs lender quotes. This is not an eligibility decision or a claim that FHA is cheaper.' };
  }
  if (loanType === 'CONVENTIONAL' && creditScore < 620 && downPayment / homePrice < .2 && pmiMonthly === null) {
    invalid('pmiMonthly', 'Conventional PMI below 620 needs a lender quote. Enter monthly PMI in Summary or estimate FHA instead. This is not a loan denial.');
  }
  const defaultWhatIf = loanType === 'VA' && creditScore < 620 && rateMode === 'planning' && downPayment < homePrice;
  if (defaultWhatIf) {
    rateMode = 'whatIf';
    interestRate = VA_WHAT_IF_RATE;
  }
  let pricing;
  try {
    pricing = pricingDetails({ loanType: loanType.toLowerCase(), creditScore, termYears,
      ltvPercent: (homePrice - downPayment) / homePrice * 100,
      aprOverride: rateMode !== 'planning' ? interestRate : loanType === 'VA' && downPayment === homePrice ? 0 : null,
      occupancy: 'primary', propertyType: 'singleFamily' });
  } catch (error) {
    if (error.action === 'enterLenderRate') throw error;
    if (error.statusCode === 400) invalid('interestRate', error.message);
    throw error;
  }
  interestRate = pricing.noteRate;
  if (rateMode === 'whatIf') {
    Object.assign(pricing, {
      rateSource: 'whatIf', calibration: 'whatIf', defaultWhatIf,
      creditTier: 'Not used for the what-if rate', activeCreditTier: null,
      source: defaultWhatIf ? 'Hypothetical starting rate; editable assumption, not a lender quote' : 'User-entered what-if rate; not a lender quote',
      sourceUrl: null, asOf: null, stale: false, baseRate: null, spreadPct: null,
      pointsAssumed: null, lockDays: null, reference: 'Hypothetical fixed-rate payment scenario; no credit-based rate prediction'
    });
    pricing.warnings.unshift(`What-if estimate using ${interestRate.toFixed(2)}% assumed interest. This rate is not a lender quote or a prediction based on your credit score. A lender quote is needed to confirm your actual rate and payment.`);
  }
  const baseLoan = round2(homePrice - downPayment);
  let fee = 0, financedFee = 0, loanAmount = baseLoan, principalInterest, mortgageInsurance;
  let feeLabel = 'Upfront loan fee', insuranceNote = '', feeRate = 0;
  const notes = [...pricing.warnings];
  if (routing) notes.unshift(routing.reason);
  let vaFeeStatus = null, feePayment = null;
  let mipDurationYears = null, annualMipRate = null;

  if (loanType === 'FHA') {
    const minimumDown = creditScore < 580 ? .10 : .035;
    if (downPayment / homePrice < minimumDown - 1e-12) invalid('downPayment', `FHA planning${routing ? ' below 620' : ''}: this score needs at least ${Number((minimumDown * 100).toFixed(1))}% down (${(homePrice * minimumDown).toFixed(2)} dollars). Increase the down payment or enter conventional lender rate and PMI quotes. No loan approval is assumed.`);
    feePayment = choice(body, 'feePayment', ['finance', 'cash']);
    feeRate = baseLoan > 0 ? FHA_UPFRONT_RATE : 0;
    fee = round2(baseLoan * feeRate);
    financedFee = feePayment === 'finance' ? fee : 0;
    loanAmount = round2(baseLoan + financedFee);
    principalInterest = round2(monthlyPrincipalInterest(loanAmount, interestRate, termYears));
    const premium = fhaPremiumTerms(baseLoan, homePrice, termYears);
    annualMipRate = baseLoan > 0 ? premium.annualRate : 0;
    mipDurationYears = baseLoan > 0 ? premium.durationYears : 0;
    mortgageInsurance = fhaFirstYearMonthlyMip(loanAmount, interestRate, principalInterest, annualMipRate, feePayment === 'finance');
    feeLabel = 'FHA upfront MIP';
    insuranceNote = `FHA MIP: first-year monthly estimate; recalculated annually as the balance falls. Duration: ${mipDurationYears} years.`;
    notes.push('Standard FHA purchase scenario. County loan limits, appraisal value, eligibility and lender approval are not evaluated.');
  } else {
    if (loanType === 'VA') {
      vaFeeStatus = choice(body, 'vaFeeStatus', ['first', 'subsequent', 'exempt']);
      feePayment = choice(body, 'feePayment', ['finance', 'cash']);
    }
    // Exact down-payment ratio avoids rounding 19.999% to 20% before PMI rules.
    const pmi = monthlyPmiEstimate({ loanType: loanType.toLowerCase(), downPercent: downPayment / homePrice * 100,
      loanAmount: baseLoan, creditScore, pmiMonthlyOverride: pmiMonthly });
    const result = calculateMortgageScenario({ loanType: loanType.toLowerCase(), price: homePrice, downPayment,
      interestRate, termYears, creditScore, propertyTaxAnnual, insuranceAnnual, hoaMonthly,
      pmiMonthly: pmi.pmiMonthly, fundingFeeExempt: vaFeeStatus === 'exempt',
      priorUse: vaFeeStatus === 'subsequent' ? 'subsequent_use' : 'first_use', financeFundingFee: feePayment === 'finance' });
    loanAmount = result.mortgage.loanAmount;
    principalInterest = result.monthly.principalInterest;
    mortgageInsurance = result.monthly.pmi;
    if (loanType === 'VA') {
      feeLabel = 'VA funding fee';
      fee = result.vaFundingFee;
      financedFee = result.financedFundingFee;
      feeRate = baseLoan > 0 ? result.vaFundingFeeRate : 0;
      insuranceNote = 'VA loans have no monthly mortgage insurance.';
      notes.push('VA fee uses the status you selected. Confirm exemption and entitlement with your lender.');
    } else {
      insuranceNote = pmi.pmiSource === 'planningEstimate'
        ? 'PMI is a planning estimate based on down payment and credit score. Enter your lender’s monthly PMI quote when available.'
        : pmi.pmiSource === 'monthlyOverride' ? 'PMI uses your monthly quote.' : 'No monthly PMI assumed at this down payment.';
    }
  }
  const monthly = { principalInterest, propertyTax: round2(propertyTaxAnnual / 12), insurance: round2(insuranceAnnual / 12),
    hoa: round2(hoaMonthly), mortgageInsurance, otherOwnership: round2(otherOwnershipMonthly) };
  monthly.mortgagePayment = round2(monthly.principalInterest + monthly.propertyTax + monthly.insurance + monthly.hoa + monthly.mortgageInsurance);
  monthly.totalHousing = round2(monthly.mortgagePayment + monthly.otherOwnership);
  const feePaidAtClosing = round2(fee - financedFee);
  const cashInputs = Object.fromEntries(['closingCosts','prepaidsEscrow','cashAvailable','moveInCosts']
    .map(key => [key, number(body,key,0,10000000,true)]));
  const {closingCosts,prepaidsEscrow,cashAvailable,moveInCosts} = cashInputs;
  const knownSubtotal = round2(downPayment + feePaidAtClosing);
  const purchaseCash = closingCosts !== null && prepaidsEscrow !== null
    ? round2(knownSubtotal + closingCosts + prepaidsEscrow) : null;
  const totalCashNeeded = purchaseCash !== null && moveInCosts !== null ? round2(purchaseCash + moveInCosts) : null;
  const reservesAfterPurchase = totalCashNeeded !== null && cashAvailable !== null ? round2(cashAvailable-totalCashNeeded) : null;
  return {
    ok: true, contract: MILITARY_MORTGAGE_CONTRACT, version: '1.4.0', pricing, routing,
    inputs: { loanType, rateMode, homePrice, downPayment, interestRate, termYears, creditScore, propertyTaxAnnual, insuranceAnnual,
      hoaMonthly, otherOwnershipMonthly, pmiMonthly: loanType === 'CONVENTIONAL' ? pmiMonthly : null, vaFeeStatus, feePayment, ...cashInputs },
    monthly, loan: { baseLoan, financedFee, loanAmount, fee, feeRate, feeLabel, feePaidAtClosing },
    // Reuse the canonical schedule after financed fees establish final principal.
    // These totals cover P&I only; do not extrapolate taxes or insurance premiums.
    amortization: { ...amortizationTotals(loanAmount, interestRate, termYears),
      principal: loanAmount, basis: 'fixed-rate-no-extra-payments',
      excludes: 'Taxes, insurance, HOA, other ownership costs and upfront cash are excluded.' },
    upfront: { downPayment, feePaidAtClosing, knownSubtotal, ...cashInputs, purchaseCash, totalCashNeeded, reservesAfterPurchase,
      cashPlanStarted:Object.values(cashInputs).some(value=>value!==null),
      excludes:purchaseCash === null ? 'Other closing costs, prepaid items and escrow deposits are not included in this subtotal.'
        : 'Purchase cash includes down payment, cash loan fee, entered other closing costs and prepaids. It includes deposits already paid; it is not the remaining amount due on closing day. Financed loan fees are not added again.' },
    mortgageInsurance: { note: insuranceNote, annualRate: annualMipRate, durationYears: mipDurationYears },
    notes, sources: loanType === 'VA' ? [VA_SOURCE] : loanType === 'FHA' ? [FHA_SOURCE] : [],
    assumptions: { rateMeaning: 'note-interest-rate-not-apr', fixedRate: true, purchaseOnly: true,
      appraisalValue: 'Assumed equal to purchase price.', rulesChecked: '2026-11-06',
      excludedCosts: 'Only ownership costs entered above are included. Taxes, insurance, dues and premiums may change.' }
  };
}
