# Mortgage Calculator pricing

The page calls `/api/mortgage` using the existing `mortgage-v2` response contract.
TheWing performs the calculations. The browser only collects, validates and renders.
No financial inputs are persisted.

## Pricing and source boundaries

`netlify/functions/_share/mortgage-pricing.js` owns:

- `RATE_CONFIG`: independently updateable conventional, FHA and VA base note rates for 10/15/20/30-year loans, date, source, points and lock assumptions.
- `CONVENTIONAL_SPREAD_PCT`: illustrative credit × LTV note-rate spreads.
- Separate illustrative VA and FHA credit spread curves.
- `PMI_ANNUAL_PCT`: annual standard-coverage borrower-paid PMI assumptions for nine credit tiers and 85/90/95/97% LTV buckets.
- `LLPA_PRICE_PCT`: Fannie Mae's base purchase price-adjustment grid, dated September 30, 2026. This is informational agency pricing, not a borrower note rate or an additional closing-cost charge.

**This release does not connect a lender pricing feed or insurer quote service.**
The 6.10% base in each product/term slot preserves the former top-tier planning
baseline; these equal seed values do not assert that different products or terms
have equal market rates. `asOf` is deliberately null. The UI flags the baseline as
undated/stale until a maintainer supplies documented rates and a real source date.
Do not use the code release date as a rate-sheet date. Configured spreads and PMI
are planning assumptions, not validated lender/insurer premiums. PMI extends the
user-proposed estimates with illustrative 780+ and 97% rows/columns.

### Updating rates

1. Obtain a rate sheet with product, term, credit, LTV, points and lock assumptions.
2. Update each supported `RATE_CONFIG.baseRates` slot and the reference description.
3. Record the actual source and `asOf` date; update points/lock assumptions.
4. Recalibrate modeled spread/PMI matrices separately if supported by quotes.
5. Run the pricing and consumer tests below. Do not add agency fee percentages to
   note-rate percentages. Do not add LLPAs again to a quoted rate or cash to close.

All percentage values in the pricing module are percentage points: `6.125` is
6.125% note interest, and `.55` is .55% annual PMI. FHA helpers retain fractional
rates (`.0055`). Rates retain four decimal places; dollars are rounded to cents.
The legacy `apr` aliases continue to mean note interest; `meta.rateMeaning`
identifies this. A regulatory APR is not calculated.

## Inputs and behavior

Existing fields/events remain. New optional inputs:

| Field | Meaning |
| --- | --- |
| `loanType: "fha"` | Standard FHA forward purchase calculation |
| `financeUpfrontMip` | Boolean; default true. Finance the 1.75% upfront premium or pay it at closing |
| `appraisalValue` | Use lower of purchase price and appraisal for purchase LTV; blank assumes price |
| `countyLoanLimit` | User-entered verified limit for the selected program; exceeding it produces a review warning |
| `occupancy` | `primary` (default), `secondHome`, `investment` |
| `propertyType` | `singleFamily` (default), `condo`, `manufactured`, `twoToFourUnits` |
| `conventionalProgram` | `standard` (default), `homeReady` (eligibility unverified) |
| `firstTimeBuyer`, `highCostArea` | Explicit booleans used only with income/AMI to flag a possible LLPA waiver |
| `incomeAmiPercent` | Qualifying income as percentage of AMI; blank stays unknown |
| `closingCosts`, `prepaidsEscrow` | Optional dollars; zero differs from unknown; exclude the separately modeled upfront loan fee |
| `includeComparisons` | Default false. Return selected scenario plus conventional/FHA alternatives |
| `ownershipYears` | Integer 1–30, default 5; comparison also returns 3-/5-year horizons |

Missing credit remains null. Estimating conventional rates or PMI below 620
requires lender quotes; this is not an eligibility denial. Fannie Mae DU has no
universal score minimum. For quoted loans, score changes never overwrite the
entered rate/PMI. Switching program in this UI clears the old program's quotes
and entered loan limit. No quoted rate/PMI is copied into another comparison.
Non-primary/non-single-family rates and applicable PMI require quotes; the informational
LLPA grid remains a base grid and omits property-specific adders. Special-program
waivers do not make modeled rates/standard-coverage PMI into program quotes.
Conventional math above 97% LTV is clearly marked outside the modeled range;
its PMI proxy uses the highest bucket. Such alternatives are excluded from the
comparison. Payment math alone never establishes eligibility.

FHA uses `fha-mortgage-insurance.js`, extracted without changing the existing
Military-Mortgage first-year premium formulas. Standard 500–579 score cases need
at least 10% equity; 580+ cases permit 96.5% LTV. Unknown credit does not imply
eligibility. FHA terms are at most 30 years and this model requires a primary
residence. Lender overlays, specialty FHA programs, DTI/reserves, county limits,
property approval and future credit-model changes require separate verification.
Annual MIP depends on term, base loan and original LTV; the $726,200 premium-table
threshold is not a substituted current conforming-loan limit. Premiums follow
annual average scheduled balances, with 11-year or term-long duration. Conventional
PMI termination projects scheduled 78% original LTV / loan midpoint assuming
current payments, not automatic cancellation at 80% or future appreciation.

## Additive outputs

- `pricing`: credit/LTV buckets, rate basis, baseline/spread, date/staleness,
  source and informational LLPA/waiver details.
- `mortgageInsurance`: PMI/MIP identity, premium source, duration and FHA monthly schedule.
- `upfrontMip`, `financedMip`: FHA fee accounting.
- `upfrontKnown`: known down payment + cash loan fee; `cashToClose` remains null
  until other closing costs and prepaids are both entered. This includes deposits
  already paid and is not a settlement statement's remaining amount due.
- `comparison`: initial payment, known cash, insurance duration, horizon costs.
  Borrowing costs include interest + MI + loan fees, including financed fees once;
  exclude principal repayment, ownership expenses, other closing costs and prepaids.
  The UI presents alternatives without choosing a winner or changing the loan.

The Military-Mortgage and Civilian-Mortgage clients continue their existing
explicit-rate workflow. Their conventional PMI uses the improved shared matrix;
their FHA helpers now import the common premium module. Public Amy, finance-budget
and TOR callers keep their contracts; unpriceable missing-credit scenarios must
provide a quote rather than receiving an invented 720 score.

## Sources checked December 3, 2026

- [Fannie Mae LLPA matrix, 09/30/2026](https://singlefamily.fanniemae.com/media/9391/display)
- [Fannie Mae credit-score requirements](https://selling-guide.fanniemae.com/sel/b3-5.1-01/general-requirements-credit-scores)
- [HUD Mortgagee Letter 2023-05, MIP table](https://www.hud.gov/sites/dfiles/OCHCO/documents/2023-05hsgml.pdf)
- [HUD credit-score guidance](https://answers.hud.gov/FHA/s/article/Does-FHA-require-a-minimum-credit-score-and-how-is-it-determined)
- [HUD periodic premium calculation](https://www.hud.gov/hud-partners/housing-premium-calculation)
- [CFPB points and lender credits](https://www.consumerfinance.gov/ask-cfpb/how-should-i-use-lender-credits-and-points-also-called-discount-points-en-136/)

Fannie Mae is the modeled agency. This implementation does not claim to duplicate
Freddie Mac Exhibit 19, lender contracts, an underwriting system or a rate-lock quote.

## Verification and release

```sh
node --test scripts/test-mortgage-pricing.mjs scripts/test-military-mortgage.mjs scripts/test-finance-utility.mjs scripts/test-finance-mortgage-bridge.mjs scripts/test-pcsu-ask-amy.mjs scripts/test-financial-analysis.mjs scripts/test-tor-financial-guidance.mjs scripts/test-tor-amy.mjs
NODE_PATH=/path/to/playwright/node_modules node scripts/test-mortgage-calculator-browser.cjs
```

Browser tests start an ephemeral server with the real mortgage handler, check
credit changes, quotes, FHA/VA, errors and 1440/768/390/320px layouts. Set
`CHROME_PATH` to a Chrome/Chromium executable and `MORTGAGE_SCREENSHOTS` to a scratch
folder as needed. No repository runtime dependency was added for testing.

The mortgage-pricing GitHub workflow runs the financial/consumer tests on PRs.
Deploy backend and Mortgage-Calculator assets together after review. The standalone page uses the same-origin `/api`, so branch deploy previews use their companion backend. Existing
Webflow iframes pointing at this directory receive the assets on deployment;
this change does not install or publish a Webflow embed. Production deployment
remains subject to the repository's human-approval rule.
