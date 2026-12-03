// Percentages here are percentage points: 6.125 = 6.125%, .55 = .55% annually.
// Agency price fees, modeled note-rate spreads and insurer premiums are separate.
import { VA_RATE_CONFIG, vaCreditTier, vaQuoteRequired } from './va-mortgage-pricing.js';
export const PRICING_VERSION = 'mortgage-pricing-2026-12-03-v2';
export const SOURCES = {
  llpa: 'https://singlefamily.fanniemae.com/media/9391/display',
  fha: 'https://www.hud.gov/sites/dfiles/OCHCO/documents/2023-05hsgml.pdf',
  credit: 'https://selling-guide.fanniemae.com/sel/b3-5.1-01/general-requirements-credit-scores'
};
// Update each product independently from a documented lender rate sheet.
// Seed values retain the previous engine's 6.10% top-tier assumption. They are
// deliberately undated: deploying this file does NOT make them current quotes.
export const RATE_CONFIG = {
  asOf: null, source: 'Illustrative planning baseline; no lender rate sheet connected',
  staleAfterDays: 7, points: 0, lockDays: null,
  reference: '780+ score, primary residence, one-unit purchase; conventional reference LTV 90%',
  baseRates: {
    conventional: {10:6.10,15:6.10,20:6.10,25:6.10,30:6.10},
    fha: {10:6.10,15:6.10,20:6.10,25:6.10,30:6.10},
    va: VA_RATE_CONFIG.baseRates
  }
};
export const CREDIT_MINIMUMS = [780,760,740,720,700,680,660,640,620];
export const LTV_MAXIMUMS = [30,60,70,75,80,85,90,95,97];
// Current Fannie Mae purchase grid, effective 2026-09-30. One-time price fees,
// applicable to terms >15 years. Last row is <=639 (including below 620).
export const LLPA_PRICE_PCT = [
  [0,0,0,0,.375,.375,.250,.250,.125],
  [0,0,0,.250,.625,.625,.500,.500,.250],
  [0,0,.125,.375,.875,1.000,.750,.625,.500],
  [0,0,.250,.750,1.250,1.250,1.000,.875,.750],
  [0,0,.375,.875,1.375,1.500,1.250,1.125,.875],
  [0,0,.625,1.125,1.750,1.875,1.500,1.375,1.125],
  [0,0,.750,1.375,1.875,2.125,1.750,1.625,1.250],
  [0,0,1.125,1.500,2.250,2.500,2.000,1.875,1.500],
  [0,.125,1.500,2.125,2.750,2.875,2.625,2.250,1.750]
];
// Independently authored planning spreads, NOT a conversion of LLPA points.
// Rows follow CREDIT_MINIMUMS; columns follow LTV_MAXIMUMS. In particular,
// 80-85% LTV can price higher than 90-95% LTV. Never add LLPA_PRICE_PCT to these.
export const CONVENTIONAL_SPREAD_PCT = [
  [0,0,0,0,.125,.125,0,0,0],
  [0,0,0,.125,.250,.250,.125,.125,.125],
  [0,0,.125,.250,.375,.375,.250,.250,.250],
  [0,0,.250,.375,.500,.500,.375,.375,.375],
  [0,0,.375,.500,.625,.625,.500,.500,.500],
  [0,0,.500,.625,.875,.875,.750,.750,.750],
  [0,0,.625,.875,1.125,1.125,1.000,1.000,1.000],
  [0,0,.875,1.125,1.375,1.375,1.250,1.250,1.250],
  [0,.125,1.125,1.375,1.500,1.625,1.500,1.500,1.500]
];
// FHA illustrative curve; VA has its own bounded table and source metadata.
const FHA_SPREAD_PCT = [0,0,.125,.125,.250,.375,.500,.625,.750];
// Borrower-paid monthly PMI: annual percentage, by score and <=85/90/95/97 LTV.
// User-proposed estimates, with illustrative 780+ and 97% extensions. Not an
// insurer rate card; reduced-coverage programs require an actual MI quote.
export const PMI_ANNUAL_PCT = [
  [.16,.28,.44,.60], [.20,.35,.55,.75], [.25,.45,.70,.90],
  [.30,.55,.85,1.05], [.40,.65,1.05,1.25], [.50,.85,1.30,1.50],
  [.65,1.10,1.65,1.85], [.80,1.30,1.95,2.15], [.95,1.50,2.25,2.45]
];
export function creditIndex(score) {
  if (score === null || score === undefined) return null;
  const i = CREDIT_MINIMUMS.findIndex(min => score >= min);
  return i < 0 ? 8 : i;
}
export function creditLabel(score) {
  if (score === null || score === undefined) return 'Not provided';
  if (score < 620) return 'Below 620 — lender review';
  const min = CREDIT_MINIMUMS[creditIndex(score)];
  return min === 780 ? '780+' : `${min}–${min+19}`;
}
export function ltvIndex(ltv) {
  const i = LTV_MAXIMUMS.findIndex(max => ltv <= max + 1e-10);
  return i < 0 ? LTV_MAXIMUMS.length-1 : i;
}
export function pricingDetails(input, now = new Date()) {
  const {creditScore:score, loanType:program, termYears:years, ltvPercent:ltv} = input;
  const row = creditIndex(score), col = ltvIndex(ltv);
  const vaTier = program === 'va' ? vaCreditTier(score) : null;
  const config = program === 'va' ? VA_RATE_CONFIG : RATE_CONFIG;
  const warnings = [];
  const waiver = input.occupancy === 'primary' && (input.conventionalProgram === 'homeReady' || (input.firstTimeBuyer === true &&
    input.incomeAmiPercent !== null && input.incomeAmiPercent <= (input.highCostArea === true ? 120 : 100)));
  const referenceScope = input.occupancy === 'primary' && input.propertyType === 'singleFamily';
  const llpa = {agency:'Fannie Mae', effectiveDate:'2026-09-30', source:SOURCES.llpa,
    priceAdjustmentPct:null, waiverAssumed:program === 'conventional' && waiver,
    scope:'Base purchase grid only; other loan attributes and lender fees may apply.',
    includedInPayment:false, note:'One-time agency price adjustment, not a note-rate increase or an additional borrower charge.'};
  if (program === 'conventional' && row !== null && ltv <= 97) {
    llpa.priceAdjustmentPct = waiver || years <= 15 ? 0 : LLPA_PRICE_PCT[row][col];
  }
  const rate = input.aprOverride ?? null;
  const baseRate = RATE_CONFIG.baseRates[program]?.[years] ?? null;
  const rateAsOf = config.asOf;
  const stale = !rateAsOf || !Number.isFinite(Date.parse(rateAsOf)) ||
    (now - new Date(rateAsOf)) / 86400000 > config.staleAfterDays || new Date(rateAsOf) > now;
  let spread = null;
  if (row !== null) {
    spread = program === 'va' ? vaTier?.spreadPct ?? null : program === 'conventional' ? CONVENTIONAL_SPREAD_PCT[row][col] : FHA_SPREAD_PCT[row];
  }
  if (rate === null && program === 'va' && score !== null && !vaTier) throw vaQuoteRequired();
  if (rate === null && program === 'conventional' && score !== null && score < 620) {
    throw Object.assign(new Error('Enter a lender interest-rate quote. Conventional scores below 620 require lender review, not an automatic denial. You can also select FHA to compare its modeled payment.'), {statusCode:400});
  }
  if (rate === null && (baseRate === null || row === null)) {
    throw Object.assign(new Error('Enter a lender interest-rate quote or a credit score and supported term. No credit score is assumed.'), {statusCode:400});
  }
  if (rate === null && !referenceScope) throw Object.assign(new Error('Enter a lender interest-rate quote for this occupancy or property type.'), {statusCode:400});
  if (rate === null) warnings.push(stale ? 'Rate baseline is illustrative and undated or stale; enter a current lender quote.' : 'Estimated note rate uses modeled spreads, not a lender quote.');
  if (score === null) warnings.push('Credit score is unknown. No score of 720 has been assumed.');
  if (program === 'conventional' && score !== null && score < 620) warnings.push('Conventional financing below 620 requires lender/AUS review. A payment calculation is not an approval.');
  if (program === 'conventional' && ltv > 97) warnings.push('LTV exceeds the modeled conventional 97% limit. Any PMI estimate uses the highest modeled bucket; financing requires lender review.');
  if (waiver && program === 'conventional') warnings.push('LLPA waiver assumes the selected program or first-time-buyer income criteria are verified. Modeled rates and standard-coverage PMI do not price this benefit; enter program-specific quotes.');
  if (!referenceScope) warnings.push('The base LLPA grid omits additional property/occupancy fees. Use lender and insurer quotes.');
  warnings.push('County loan limits, appraisal and underwriting eligibility require lender verification.');
  return {version:PRICING_VERSION,
    creditTier:program === 'va' ? vaTier ? `${vaTier.min}–${vaTier.max}` : 'Lender-specific pricing required' : creditLabel(score),
    activeCreditTier:program === 'va' && rate === null ? {min:vaTier.min,max:vaTier.max} : null,
    calibration:program === 'va' ? rate === null ? config.calibration : 'userQuote' : null,
    sourceUrl:program === 'va' && rate === null ? config.sourceUrl : null,
    ltvPercent:ltv,
    ltvBucket:ltv > 97 ? '>97% — outside conventional model' : `${col ? LTV_MAXIMUMS[col-1] : 0}–${LTV_MAXIMUMS[col]}%`,
    rateSource:rate !== null ? 'override' : 'creditLtvPlanning',
    noteRate:rate !== null ? Number(rate.toFixed(4)) : Number((baseRate + spread).toFixed(4)),
    baseRate:rate !== null ? null : baseRate, spreadPct:rate !== null ? null : spread,
    asOf:rate === null ? rateAsOf : null, source:rate === null ? config.source : 'User-entered note-rate quote', stale:rate === null && stale,
    pointsAssumed:config.points, lockDays:config.lockDays, reference:config.reference,
    llpa:program === 'conventional' ? llpa : null, warnings};
}
