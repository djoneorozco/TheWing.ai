# Military Mortgage: Calculator, Visualization and Summary

Version 1.5.1 preserves the compact dark calculator in the supplied reference. The separate view controls replace the content in the same panel. Entries remain in memory when switching views. No chat service, account, or browser persistence is used.

## Files

- `index.html`, `style.css`, `app.js`: screenshot-matched calculator and shared result state.
- `views.js`: charts, plain-language summary, accessible view switching and iframe sizing.
- `controls.js`, `controls.css`: separate Calculator / Visualization / Summary buttons.
- `embed/calculator-inline.html`: recommended Webflow calculator embed, on the same page as the other PCSUnited financial tools.
- `embed/view-buttons.html`: separate buttons embed, usable with either installation below.
- `embed/calculator.html`: optional hosted-iframe alternative.
- `netlify/functions/_share/military-mortgage.js`: additive amortization output from the existing backend engine.

## Deployment and Webflow installation

These are source changes and paste-ready embeds; they do not publish themselves. Deploy the updated `Military-Mortgage/` assets and shared backend module to the existing TheWing Netlify site before installing the embeds. The existing `/api/mortgage` route and `military-mortgage-v1` contract remain in use. No new dependencies or environment variables are required.

Recommended installation (preserves same-page PCSUnited handoffs):

1. Replace the old calculator embed with the complete contents of `embed/calculator-inline.html`.
2. Place `embed/view-buttons.html` in a separate Webflow Code Embed above or below the calculator.
3. Keep one calculator instance per page. Remove the prior calculator scripts to prevent duplicate IDs or initialization.
4. Publish through the normal Webflow review process after checking Preview/staging.

The inline calculator embed contains scoped HTML/CSS and loads `app.js` and `views.js` from `https://thewing.netlify.app/Military-Mortgage/`. The button embed contains its own styles and logic. Each is below 50,000 characters. Both embeds must be on the same page; the controls may appear before or after the calculator.

Optional iframe installation: use `embed/calculator.html` instead of the inline calculator and pair it with the same button embed. It loads `?embedded=1` to hide duplicate internal buttons. The supplied frame ID and `referrerpolicy="origin"` allow the buttons to switch screens and resize the frame. The bridge accepts only messages from the actual parent/frame and the expected origin. It transmits view and height, not financial data. Existing page-level financial consumers should use the recommended inline installation; their window APIs/events stay in the same document there.

## Behavior

- Calculator starts with $250,000 price, $0 down, 720 credit score and VA planning pricing. Reserves remain unknown until entered.
- Automatic pricing uses the shared credit/LTV planning model. Summary → Rate & cost details → Interest rate source can switch to a lender quote, which is never changed by credit-score edits. The baseline is illustrative and undated, not live lender pricing. Conventional PMI is separately estimated from credit and LTV.
- Main headline rounds to whole dollars to match the reference. Visualization, Summary and event payloads retain cents. Example: $1,943.20 displays as $1,943 on the main card.
- Rate, term, tax, insurance, HOA, other ownership costs, funding-fee status and quoted PMI remain editable under Summary → Rate & cost details.
- Visualization shows an interactive monthly-cost doughnut and a principal-versus-interest bar over the chosen term. Legend buttons support keyboard activation and expose the same data as text.
- Summary explains the selected scenario and shows the existing monthly/loan cost breakdown. It does not require Amy, Elena, or an AI request.
- Pending, invalid and failed calculations clear the financial visuals; no previous result is reused. Retry is available on all relevant screens. Blank reserves remain unknown.

## Credit-score routing (2026-12-03)

Conventional scores 780–850 share the top modeled tier. VA has an independent table: its current illustrative top band is 760–850, with 20-point bands from 620 through 759. The interface displays the exact active VA band returned by the backend. The supported score range is 500–850, with a specific validation message for 860. Conventional automatic pricing below 620 visibly switches the selector and all result/handoff fields to FHA and explains why. This is a pricing fallback, not an underwriting denial or a claim that FHA is cheaper. VA never switches to FHA. VA automatic pricing below 620 now produces a payment using a 7.00% what-if starting assumption, configured in `VA_WHAT_IF_RATE`. This is deliberately independent of the credit pricing table, not a lender rate or an extrapolation from 620. The user can select **Adjust what-if rate** to enter another assumption without contacting a lender. VA fees and no monthly mortgage insurance remain intact. The Total Monthly Housing Cost panel replaces the normal source line with **Poor credit score (below-620 planning band) · What-if estimate only. A lender quote is needed to confirm your actual rate and payment.** This is a calculator planning category, not a standardized credit-rating category or a loan denial. Entered lender quotes stay fixed. A cash purchase does not need an interest assumption.

Automatic mode resumes the VA table when the score returns to 620+. An explicitly selected what-if rate stays fixed until the user changes rate source. The response and all handoffs identify the effective `rateMode: "whatIf"` and `pricing.rateSource: "whatIf"`; the original auto-mode selection remains in the UI so crossing back above the cutoff can resume automatic pricing. The original standalone Mortgage-Calculator contract is unchanged.

FHA estimates enforce at least 3.5% down for scores 580+ and 10% for 500–579. Insufficient down payment gets actionable guidance, without changing the entered cash amount. Conventional quote mode below 620 requires a monthly PMI quote when below 20% down (explicit zero is supported); the interface also offers an FHA estimate button. FHA includes upfront MIP, its financing choice and the existing annual-premium/duration rules.

Existing inline Webflow embeds are upgraded by the shared app script, including rate-mode controls and explanatory text. Rebuilt embeds and the generated Civilian-Mortgage page use the same source. No Webflow publication is needed for already-installed embeds that load the hosted app script; verify the actual host after deployment.

## VA source and calibration

`netlify/functions/_share/va-mortgage-pricing.js` owns the VA bands, base rates and source metadata independently of Fannie Mae LLPAs. The 620+ values remain the previous **illustrative** assumptions; they have not been calibrated to a lender sheet. Source URL, lender, as-of date, points and lock duration are unknown, not invented. The rate config returned to clients explicitly reports `calibration: "illustrative"` and `stale: true`. The 760–850 band is a property of this model, not a universal VA lender rule.

To replace these assumptions with lender pricing, first obtain the chosen lender's dated VA **purchase** sheet. Verify the applicable term, loan amount, LTV, property/occupancy, lock period, points and lender/broker fees. Resolve price adjustments against the actual rate/price grid at a stated points target; **never add wholesale price points directly to the note rate**. Record supported scope and source metadata, update explicit score bounds, and test the derived quotes against the source sheet. Unsupported combinations must request a quote. An advertised best-case rate alone does not calibrate the credit tiers. No lender feed is installed by this release.

## Calculation and compatibility

Existing VA, FHA and conventional monthly calculations are retained. The optional `rateMode: "planning"` enables automatic rates and conventional-to-FHA routing below 620. `rateMode: "whatIf"` accepts an explicit hypothetical note rate (including zero); it never represents a lender quote. Omitting rateMode preserves the legacy explicit-rate API contract. The response adds `pricing` and `routing`; `inputs` always contains the effective loan type and note rate. Handoffs use those same effective values. `setInputs({interestRate: number})` selects quote mode unless an explicit rateMode accompanies it; null selects planning mode. The API adds `amortization` using the existing `amortizationTotals` helper after financed fees establish the final loan principal. No alternate mortgage formula is introduced in the browser. Monthly result keys, API routing and CORS are preserved.

Amortization describes fixed-rate principal and interest with no extra payments, using full-precision payment math. Lender payment rounding can slightly change the final installment. It excludes taxes, insurance, HOA and upfront cash. There is no speculative lifetime projection of insurance, taxes or HOA. An older API that lacks amortization still supplies the monthly chart, with term totals explicitly unavailable.

Down payment + cash loan fee remains the backward-compatible **known subtotal**. Summary → Cash needed to buy this home accepts four optional dollar amounts: `closingCosts` (other costs net of credits, excluding loan fee and prepaids), `prepaidsEscrow`, `cashAvailable` (usable cash before the purchase, including deposits already paid), and `moveInCosts`. Blank means unknown; explicit 0 means none.

The canonical mortgage result adds `upfront.purchaseCash`, `totalCashNeeded`, `reservesAfterPurchase`, and `cashPlanStarted`. Purchase cash includes down payment and cash-paid loan fees once; financed fees remain in principal. Moving costs are deducted separately from usable cash. This is a total purchase budget, not the outstanding closing-day wire amount. Confirm lender figures using the [CFPB Closing Disclosure guide](https://www.consumerfinance.gov/owning-a-home/closing-disclosure/).

For standalone calculators without linked Financial Utility reserves, if any purchase-cash field is used, its calculated reserve takes precedence and the manual Emergency Fund control is disabled. An incomplete cash plan yields unknown reserves. Without a cash plan, an explicitly entered after-closing reserve remains supported and is never reduced again. The former $8,500 example is no longer treated or displayed as entered cash.

Preserved APIs: `window.PCSU_FINANCIAL_INPUT_PANEL`, `window.PCSUnitedMilitaryMortgage`, `getInputs`, `setInputs`, refresh methods and existing `pcsunited:*` input events. New presentation API: `window.PCSUnitedMortgageViews.setView('calculator'|'visualization'|'summary')` and `getView()`. New view events: `pcsunited:mortgage-view-request`, `pcsunited:mortgage-view-changed`, `pcsunited:mortgage-views-ready`.

## Local verification

Run from the repository root:

```sh
node scripts/build-mortgage-embeds.mjs
node --test scripts/test-military-mortgage.mjs
PORT=8144 node scripts/preview-military-mortgage.mjs
```

Visit `http://127.0.0.1:8144/Military-Mortgage/`, `inline-preview.html`, or `embed-preview.html` under that directory. The preview server calls the real local Netlify mortgage handler.

With Playwright available, run `node scripts/test-mortgage-views-browser.cjs`. The test accepts `MORTGAGE_PREVIEW_URL`, `CHROME_PATH`, and `MORTGAGE_SCREENSHOTS`. Browser verification covers screen switching, keyboard charts/sliders, program changes, missing/zero values, errors/retry, stale responses, mobile overflow, same-page embeds, and cross-origin iframe controls/resize. Build regenerated embeds before testing or deployment.


## Linked Financial Utility reserves

Install `<script defer src="https://thewing.netlify.app/Webflow/financial-reserves-bridge.js"></script>` in the PCSU Financial Guidance page footer. It supplements the existing income/budget embeds; no replacement of the Financial Utility form is required. The script reads `capitalReservesTotal`, including explicit zero, on `pcsu:financial-income-change` and after iframe reload/handshake. Blank/invalid remains null, independently of income completeness. Messages validate origin, exact parent/frame, version and monotonic revision.

The budget displays current reserves before purchase costs. Mortgage Summary receives the same amount in `cashAvailable`, with the linked field read-only. The canonical mortgage engine deducts down payment, cash loan fees, closing costs, prepaids and moving costs once. The calculator’s Emergency Fund immediately displays the current linked savings balance, including while mortgage calculations are pending or invalid. It stays separate from Summary’s after-purchase cash, which remains unknown until cost entries are complete; entering zero explicitly is supported. The existing after-closing handoff still carries only the backend remainder, never the current savings balance. Later source edits/clears recalculate or clear remaining funds without changing income, loan pricing or down payment. An existing manual after-closing amount is no longer authoritative once the source is linked. Hosts without the new bridge retain manual entry. No balances are persisted.
