// VA purchase planning is independent of conventional LLPA/PMI grids.
// Retains the existing illustrative 620+ assumptions until a lender-specific
// rate/price sheet is calibrated. These are NOTE-RATE percentage-point spreads,
// never wholesale price adjustments. No automatic extrapolation below 620.
export const VA_RATE_CONFIG = {
  version: 'va-planning-2026-12-03-v2',
  calibration: 'illustrative', lender: null, sourceUrl: null, asOf: null,
  source: 'Illustrative VA planning table; no calibrated lender rate sheet',
  staleAfterDays: 7, points: null, lockDays: null,
  reference: 'VA purchase, primary residence, one-unit property; 760–850 modeled reference tier',
  baseRates: {10:6.10,15:6.10,20:6.10,25:6.10,30:6.10},
  tiers: [
    {min:760,max:850,spreadPct:0},
    {min:740,max:759,spreadPct:.125},
    {min:720,max:739,spreadPct:.250},
    {min:700,max:719,spreadPct:.375},
    {min:680,max:699,spreadPct:.500},
    {min:660,max:679,spreadPct:.625},
    {min:640,max:659,spreadPct:.750},
    {min:620,max:639,spreadPct:.875}
  ]
};

export function vaCreditTier(score) {
  if (!Number.isInteger(score)) return null;
  return VA_RATE_CONFIG.tiers.find(tier => score >= tier.min && score <= tier.max) ?? null;
}

// Scenario starting point only: not market data, a credit spread or a quote.
// The military client labels this assumption and lets the user change it.
export const VA_WHAT_IF_RATE = 7.00;

export function vaQuoteRequired() {
  return Object.assign(new Error('VA pricing at this credit score requires a lender-specific interest-rate quote. Your VA selection and entries are kept. Enter a lender rate to calculate the payment; this is not a loan denial.'), {
    statusCode:400, code:'INVALID_INPUT', field:'interestRate', action:'enterLenderRate'
  });
}
