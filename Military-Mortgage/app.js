/* PCSUnited Military Mortgage v1.5.1 — thin client; TheWing backend calculates. */
(() => {
  'use strict';
  const root = document.getElementById('pcsu-financial-input-panel');
  if (!root || root.dataset.initialized) return;
  root.dataset.initialized = 'true';
  const civilian=root.dataset.audience==='civilian';
  const CONTRACT = 'military-mortgage-v1';
  const $ = id => root.querySelector(`#${id}`);
  // Upgrade existing same-page embeds too; hosts may still contain older HTML.
  if (!$('fi-rate-mode')) {
    const holder = document.createElement('div');
    holder.innerHTML = '<label class="fi-label" for="fi-rate-mode">Interest rate source</label><select class="fi-control" id="fi-rate-mode"><option value="planning">Estimate from credit &amp; down payment</option><option value="quote">Use my lender rate</option></select>';
    $('fi-interest-rate').parentElement.before(holder);
    $('fi-interest-rate').value = '';
  }
  if (!$('fi-rate-mode').querySelector('[value="whatIf"]')) {
    const option = document.createElement('option');
    option.value = 'whatIf'; option.textContent = 'Use a what-if rate';
    $('fi-rate-mode').append(option);
  }
  const creditHint = $('fi-credit-score').closest('.fi-field').querySelector('.fi-hint');
  creditHint.id = 'fi-credit-help';
  $('fi-credit-score').setAttribute('aria-describedby', creditHint.id);
  for (const id of ['fi-credit-score', 'fi-credit-score-slider']) $(id).min = '500';
  $('fi-credit-score-slider').closest('.fi-slider-wrap').querySelector('.fi-slider-scale span').textContent = '500';
  const routeNote = document.createElement('p');
  routeNote.className = 'fi-hint'; routeNote.id = 'fi-routing-note'; routeNote.setAttribute('role', 'status'); routeNote.hidden = true;
  creditHint.after(routeNote);
  const fhaButton = document.createElement('button');
  fhaButton.type = 'button'; fhaButton.id = 'fi-estimate-fha'; fhaButton.textContent = 'Estimate FHA instead'; fhaButton.className = $('fi-retry').className; fhaButton.hidden = true;
  $('fi-retry').after(fhaButton);
  const fhaSummaryButton = fhaButton.cloneNode(true);
  fhaSummaryButton.id = 'fi-estimate-fha-summary'; $('fi-pmi-options').append(fhaSummaryButton);
  const quoteButton = document.createElement('button');
  quoteButton.type = 'button'; quoteButton.id = 'fi-enter-lender-rate'; quoteButton.textContent = 'Enter lender rate'; quoteButton.hidden = true;
  $('fi-retry').after(quoteButton);
  const whatIfButton = document.createElement('button');
  whatIfButton.type = 'button'; whatIfButton.id = 'fi-adjust-what-if';
  whatIfButton.textContent = 'Adjust what-if rate'; whatIfButton.hidden = true;
  $('fi-retry').after(whatIfButton);
  const money = value => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
  const headlineMoney = value => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
  const clone = value => JSON.parse(JSON.stringify(value));
  const fields = {
    homePrice: 'fi-home-price', downPayment: 'fi-down-payment', creditScore: 'fi-credit-score',
    interestRate: 'fi-interest-rate', termYears: 'fi-term-years', propertyTaxAnnual: 'fi-property-tax',
    insuranceAnnual: 'fi-insurance', hoaMonthly: 'fi-hoa', otherOwnershipMonthly: 'fi-other-costs',
    closingCosts:'fi-closing-costs', prepaidsEscrow:'fi-prepaids', cashAvailable:'fi-cash-available', moveInCosts:'fi-move-in',
    pmiMonthly: 'fi-pmi', loanType: 'fi-loan-type', rateMode: 'fi-rate-mode', vaFeeStatus: 'fi-va-fee-status', feePayment: 'fi-fee-payment'
  };
  const selectors = new Set(['loanType', 'rateMode', 'vaFeeStatus', 'feePayment']);
  const sliders = ['home-price', 'down-payment', 'credit-score', 'emergency-fund'];
  let revision = 0, controller = null, timer = null, result = null, currentInput = null;
  let touched = false, homeTouched = false, reserveTouched = false, basicBrain = null, comp = null, market = null;
  let capitalReservesLinked = false, capitalReserves = null;
  const cashSource = document.createElement('p');
  cashSource.id = 'fi-cash-source'; cashSource.className = 'fi-hint'; cashSource.hidden = true;
  $('fi-cash-available').after(cashSource);

  function readNumber(element) {
    const value = element.value.trim() === '' ? null : Number(element.value);
    return value !== null && Number.isFinite(value) ? value : null;
  }
  function capture() {
    const data = { contract: CONTRACT };
    for (const [key, id] of Object.entries(fields)) data[key] = selectors.has(key) ? $(id).value : readNumber($(id));
    if (data.rateMode === 'planning') data.interestRate = null;
    if (data.loanType !== 'CONVENTIONAL') data.pmiMonthly = null;
    return data;
  }
  function showState(state, message) {
    root.dataset.state = state;
    $('fi-total-cost-source').textContent = message;
    $('fi-total-monthly-cost').textContent = state === 'ready' ? headlineMoney(result.monthly.totalHousing) : '—';
    $('fi-total-monthly-cost').title = state === 'ready' ? `${money(result.monthly.totalHousing)} / month; rounded here to the nearest dollar.` : '';
    $('fi-result-details').hidden = state !== 'ready';
    $('fi-breakdown-status').hidden = state === 'ready';
    $('fi-breakdown-status').textContent = message;
    $('fi-retry').hidden = state !== 'error';
    quoteButton.hidden = state !== 'quote-required';
    whatIfButton.hidden = state !== 'ready' || result?.inputs.rateMode !== 'whatIf';
    if (state === 'quote-required') $('fi-rate-label').textContent = 'Lender quote needed';
  }
  function markInvalid(element, message) {
    element.setAttribute('aria-invalid', 'true');
    element.setAttribute('aria-describedby', 'fi-total-cost-source');
    if (element.closest('details')) {
      element.closest('details').open = true;
      window.dispatchEvent(new CustomEvent('pcsunited:mortgage-view-request', { detail: { view: 'summary', focus: false } }));
    }
    showState('invalid', message);
  }
  function validate() {
    for (const [key, id] of Object.entries(fields)) {
      const el = $(id);
      el.removeAttribute('aria-invalid');
      if (key === 'pmiMonthly' && currentInput.loanType !== 'CONVENTIONAL') continue;
      if (selectors.has(key)) continue;
      const optional = ['pmiMonthly','closingCosts','prepaidsEscrow','cashAvailable','moveInCosts'].includes(key) || (key === 'interestRate' && currentInput.rateMode === 'planning');
      el.required = !optional;
      if ((!optional && readNumber(el) === null) || !el.checkValidity()) {
        const label = root.querySelector(`label[for="${id}"]`).childNodes[0].textContent.trim();
        markInvalid(el, key === 'creditScore' ? 'Enter a whole credit score from 500 to 850. Scores above 850 are outside this mortgage model.' : `Enter a valid ${label.toLowerCase()}.`);
        return false;
      }
    }
    if (currentInput.downPayment > currentInput.homePrice) {
      markInvalid($('fi-down-payment'), 'Down payment cannot exceed the home price.');
      return false;
    }
    return true;
  }
  function paintSlider(name) {
    const el = $(`fi-${name}-slider`);
    const percent = (Number(el.value) - Number(el.min)) / (Number(el.max) - Number(el.min)) * 100;
    $(`fi-${name}-fill`).style.width = `${percent}%`;
    $(`fi-${name}-knob`).style.left = `${percent}%`;
    el.setAttribute('aria-valuetext', name === 'down-payment' ? `${el.value}% down` : name === 'credit-score' ? el.value : money(Number(el.value)));
  }
  function syncSliders() {
    for (const name of sliders) {
      const slider = $(`fi-${name}-slider`);
      let value = readNumber($(`fi-${name}`));
      if (name === 'down-payment') {
        const price = readNumber($('fi-home-price'));
        value = price > 0 && value !== null ? value / price * 100 : 0;
        slider.max = value > 20 ? '100' : '20';
        const labels = slider.closest('.fi-slider-wrap').querySelectorAll('.fi-slider-scale span');
        labels[1].textContent = value > 20 ? '50%' : '10%';
        labels[2].textContent = value > 20 ? '100%' : '20%';
        $('fi-down-payment-pct').textContent = `${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}% of price`;
      }
      slider.value = String(Math.min(Number(slider.max), Math.max(Number(slider.min), value ?? Number(slider.min))));
      paintSlider(name);
    }
  }
  function syncLabels() {
    const data = currentInput;
    $('fi-va-options').hidden = data.loanType !== 'VA';
    $('fi-fee-options').hidden = data.loanType === 'CONVENTIONAL' || (data.loanType === 'VA' && data.vaFeeStatus === 'exempt');
    $('fi-pmi-options').hidden = data.loanType !== 'CONVENTIONAL';
    const rate = result?.inputs.interestRate ?? data.interestRate;
    const whatIf = result?.inputs.rateMode === 'whatIf' || data.rateMode === 'whatIf';
    const defaultWhatIf = data.rateMode === 'planning' && data.loanType === 'VA' && data.creditScore !== null && data.creditScore < 620 && data.downPayment < data.homePrice;
    $('fi-rate-mode').querySelector('[value="planning"]').textContent = defaultWhatIf ? 'Use default what-if rate' : 'Estimate from credit & down payment';
    $('fi-interest-rate').disabled = data.rateMode === 'planning';
    if (data.rateMode === 'planning') $('fi-interest-rate').value = rate ?? '';
    root.querySelector('label[for="fi-interest-rate"]').textContent = whatIf || defaultWhatIf ? 'What-if interest rate (%)' : data.rateMode === 'quote' ? 'Lender interest rate (%)' : 'Estimated interest rate (%)';
    $('fi-interest-rate').placeholder = data.rateMode === 'planning' ? defaultWhatIf ? 'Loading what-if assumption' : 'Calculated from credit and LTV' : whatIf ? 'Enter a what-if note rate' : 'Enter lender note rate';
    $('fi-interest-rate').parentElement.querySelector('.fi-hint').textContent = whatIf || defaultWhatIf ? 'Hypothetical assumption, not a lender quote. Select “Use a what-if rate” to edit. Credit changes do not change this assumed rate.' : 'Select “Use my lender rate” to enter a quote, or “Use a what-if rate” to test an assumption. Note rate is used for payments; APR includes fees.';
    $('fi-rate-label').textContent = rate === null ? data.rateMode === 'planning' ? 'Estimating rate…' : 'Enter rate in Summary' : `${whatIf ? 'What-if' : data.rateMode === 'planning' ? 'Estimated' : 'Lender'} rate: ${rate.toFixed(4).replace(/0{1,2}$/, '')}%`;
    creditHint.textContent = data.creditScore === null ? 'Enter your credit score to estimate pricing. No credit score is assumed.'
      : data.loanType === 'VA' && result?.loan.loanAmount === 0 ? 'No mortgage balance is financed. Credit does not change the remaining taxes, insurance or other ownership costs.'
      : data.loanType === 'VA' && data.rateMode === 'quote' ? 'VA uses your entered lender rate. Changing credit scores does not replace that quote. VA has no monthly mortgage insurance.'
      : whatIf || defaultWhatIf ? `This what-if rate is an editable assumption, not pricing derived from your credit score. A lender quote is needed to confirm actual terms.${data.loanType === 'VA' ? ' VA stays selected and has no monthly mortgage insurance.' : ''}`
      : data.loanType === 'VA' ? result?.pricing?.activeCreditTier
        ? `VA modeled tier: ${result.pricing.creditTier}. Scores in this band share the same estimated rate. This table is illustrative, not calibrated lender pricing. VA has no monthly mortgage insurance.`
        : 'VA pricing is lender-specific. Below 620, use an editable what-if rate to estimate a payment. VA stays selected.'
      : data.creditScore >= 780 && data.creditScore <= 850
      ? `780–850 is the top pricing tier. A higher score within this tier does not reduce the modeled ${data.loanType === 'CONVENTIONAL' ? 'rate or PMI' : 'rate'}.`
      : data.loanType === 'FHA' ? 'Credit affects the FHA planning rate. FHA mortgage insurance follows loan amount, down payment and term rules. Lender approval is separate.'
      : data.creditScore < 620 ? 'Below 620, automatic pricing offers FHA. Conventional estimates need lender rate and PMI quotes; lender approval is separate.'
      : 'Credit tiers and down payment affect the estimated rate and PMI. A lender rate entered in Summary stays fixed.';
    fhaButton.hidden = fhaSummaryButton.hidden = !(data.loanType === 'CONVENTIONAL' && data.creditScore < 680);
    if (data.loanType !== 'FHA' || data.creditScore >= 620) routeNote.hidden = true;
    $('fi-down-payment').closest('.fi-field').querySelector('.fi-hint').textContent = data.loanType === 'VA'
      ? 'VA buyers may leave this at $0 or test the impact of cash down.'
      : data.loanType === 'FHA' ? `FHA planning minimum: ${data.creditScore < 580 ? '10%' : '3.5%'} down at this score. Lender approval is separate.`
      : 'Enter your planned cash down payment. Review program requirements with a lender.';
    const text = value => value === null ? 'not entered' : money(value);
    const fee = data.loanType === 'VA'
      ? `VA ${data.vaFeeStatus === 'exempt' ? 'fee exemption selected' : `${data.vaFeeStatus === 'first' ? 'first' : 'subsequent'} use; fee ${data.feePayment === 'finance' ? 'financed' : 'paid at closing'}`}`
      : data.loanType === 'FHA' ? `FHA upfront MIP ${data.feePayment === 'finance' ? 'financed' : 'paid at closing'}` : 'Conventional loan';
    $('fi-assumptions-summary').textContent = `Scenario assumptions: ${rate ?? '—'}% fixed interest · ${data.termYears} years · ${text(data.propertyTaxAnnual)} annual tax · ${text(data.insuranceAnnual)} annual insurance · ${text(data.hoaMonthly)} monthly HOA · ${text(data.otherOwnershipMonthly)} other monthly costs. ${fee}. ${whatIf ? 'What-if interest assumption, not a lender quote or credit-based rate prediction.' : data.rateMode === 'planning' ? 'Illustrative rate baseline, not a current lender quote.' : ''} Edit below.`;
  }
  function handoff() {
    const reserve = readNumber($('fi-emergency-fund'));
    const validReserve = reserveTouched && reserve !== null && $('fi-emergency-fund').checkValidity() ? reserve : null;
    return {
      source: 'PCSUnited-Military-Mortgage', version: '1.5.1', status: root.dataset.state,
      ready: root.dataset.state === 'ready', revision, ...clone(currentInput || capture()),
      rateMode: result?.inputs.rateMode ?? currentInput?.rateMode ?? 'planning',
      interestRate: result?.inputs.interestRate ?? currentInput?.interestRate ?? null,
      totalMonthlyHousingCost: result?.monthly.totalHousing ?? null,
      mortgagePayment: result?.monthly.mortgagePayment ?? null,
      mortgageEstimate: result ? clone(result) : null,
      emergencyFund: capitalReservesLinked ? result?.upfront.reservesAfterPurchase ?? null : validReserve, emergencyFundBasis: 'after-closing', emergencyFundUserEntered: reserveTouched,
      capitalReservesLinked,
      hasUserInteracted: touched
    };
  }
  function emit() {
    const detail = handoff();
    window.dispatchEvent(new CustomEvent('pcsunited:financial-input-updated', { detail: clone(detail) }));
    window.dispatchEvent(new CustomEvent(touched ? 'pcsunited:mortgage-input-updated' : 'pcsunited:mortgage-input-preloaded', { detail: clone(detail) }));
  }
  function renderRows(id, rows) {
    const target = $(id);
    target.replaceChildren();
    for (const [label, value] of rows) {
      const line = document.createElement('div'); line.className = 'fi-line';
      const dt = document.createElement('dt'); dt.textContent = label;
      const dd = document.createElement('dd'); dd.textContent = money(value);
      line.append(dt, dd); target.append(line);
    }
  }
  function renderResult() {
    const m = result.monthly, loan = result.loan;
    syncLabels();
    const calculated=result.upfront.cashPlanStarted;
    if (capitalReservesLinked) {
      renderLinkedReserves();
    } else {
      $('fi-emergency-fund').disabled=calculated;
      $('fi-emergency-fund-slider').disabled=calculated;
      if(calculated){
        if(!Object.hasOwn($('fi-emergency-fund').dataset,'manualValue')) $('fi-emergency-fund').dataset.manualValue=$('fi-emergency-fund').value;
        $('fi-emergency-fund').value=result.upfront.reservesAfterPurchase??'';
      }else if(Object.hasOwn($('fi-emergency-fund').dataset,'manualValue')){
        $('fi-emergency-fund').value=$('fi-emergency-fund').dataset.manualValue;delete $('fi-emergency-fund').dataset.manualValue;
      }
      $('fi-emergency-fund').closest('.fi-field').querySelector('.fi-hint').textContent=calculated
        ? 'Calculated from Summary → Cash needed to buy this home. Complete those fields to see cash remaining.'
        : 'Enter cash expected after all purchase and moving costs, or calculate it under Summary → Cash needed to buy this home.';
      $('fi-emergency-fund').placeholder = calculated ? 'Complete purchase costs in Summary' : 'Not entered';
    }
    syncSliders();
    renderRows('fi-monthly-breakdown', [
      ['Principal & interest', m.principalInterest], ['Property taxes', m.propertyTax],
      ['Homeowners insurance', m.insurance], ['HOA', m.hoa],
      [currentInput.loanType === 'FHA' ? 'FHA MIP · first year' : 'Mortgage insurance', m.mortgageInsurance],
      ['Mortgage + tax, insurance & HOA', m.mortgagePayment], ['Other ownership costs', m.otherOwnership],
      ['Total monthly housing cost', m.totalHousing]
    ]);
    renderRows('fi-loan-breakdown', [
      ['Base loan', loan.baseLoan], [loan.feeLabel, loan.fee], ['Fee financed', loan.financedFee],
      ['Total loan amount', loan.loanAmount], ['Down payment', result.upfront.downPayment],
      ['Loan fee paid at closing', loan.feePaidAtClosing], ['Down payment + cash loan fee', result.upfront.knownSubtotal]
    ]);
    $('fi-upfront-note').textContent = result.upfront.excludes;
    $('fi-mi-note').textContent = result.mortgageInsurance.note;
    $('fi-program-note').textContent = result.notes.join(' ');
    const whatIf = result.inputs.rateMode === 'whatIf';
    const poorCredit = currentInput.creditScore < 620 && loan.loanAmount > 0;
    showState('ready', poorCredit
      ? `Poor credit score (below-620 planning band) · ${whatIf ? 'What-if estimate only. A lender quote is needed to confirm your actual rate and payment.' : currentInput.rateMode === 'quote' ? 'Uses your entered lender rate. Confirm your quote and final terms with the lender.' : 'Planning estimate only. A lender quote is needed to confirm your actual rate and payment.'}`
      : `${currentInput.loanType === 'FHA' ? 'FHA' : touched ? 'TheWing' : 'Example'} estimate · ${whatIf ? 'what-if rate assumption, not a lender quote' : currentInput.rateMode === 'planning' ? 'illustrative rate, not a lender quote' : 'uses entered lender rate'}`);
    emit();
  }
  function validResponse(data, input) {
    if (!data?.ok || data.contract !== CONTRACT || !data.monthly || !data.loan || !data.inputs || !data.upfront) return false;
    const expectedMode = input.rateMode === 'planning' && input.loanType === 'VA' && input.creditScore < 620 && input.downPayment < input.homePrice ? 'whatIf' : input.rateMode;
    if (data.inputs.rateMode !== expectedMode || (expectedMode === 'whatIf' && data.pricing?.rateSource !== 'whatIf')) return false;
    const numberKeys = ['principalInterest','propertyTax','insurance','hoa','mortgageInsurance','otherOwnership','mortgagePayment','totalHousing'];
    if (!numberKeys.every(k => typeof data.monthly[k] === 'number' && Number.isFinite(data.monthly[k]) && data.monthly[k] >= 0)) return false;
    const m = data.monthly;
    if (Math.abs(m.principalInterest + m.propertyTax + m.insurance + m.hoa + m.mortgageInsurance - m.mortgagePayment) > 0.011 || Math.abs(m.mortgagePayment + m.otherOwnership - m.totalHousing) > 0.011) return false;
    for (const key of ['loanType','homePrice','downPayment','interestRate','termYears','creditScore','propertyTaxAnnual','insuranceAnnual','hoaMonthly','otherOwnershipMonthly','pmiMonthly','closingCosts','prepaidsEscrow','cashAvailable','moveInCosts']) {
      if (key === 'interestRate' && input.rateMode === 'planning') {
        if (!Number.isFinite(data.inputs.interestRate) || data.inputs.interestRate < 0 || data.inputs.interestRate > 30 || data.pricing?.noteRate !== data.inputs.interestRate) return false;
        continue;
      }
      if (['loanType','pmiMonthly'].includes(key) && input.rateMode === 'planning' && input.loanType === 'CONVENTIONAL' && input.creditScore < 620 && data.routing?.from === 'CONVENTIONAL' && data.routing?.to === 'FHA' && data.inputs.loanType === 'FHA' && data.inputs.pmiMonthly === null) continue;
      if (data.inputs[key] !== input[key]) return false;
    }
    if (input.loanType === 'VA' && data.inputs.vaFeeStatus !== input.vaFeeStatus) return false;
    if (input.loanType !== 'CONVENTIONAL' && data.inputs.feePayment !== input.feePayment) return false;
    return ['baseLoan','financedFee','loanAmount','fee','feePaidAtClosing'].every(k => Number.isFinite(data.loan[k]) && data.loan[k] >= 0)
      && ['downPayment','feePaidAtClosing','knownSubtotal'].every(k => typeof data.upfront[k] === 'number' && Number.isFinite(data.upfront[k]) && data.upfront[k] >= 0)
      && Math.abs(data.loan.baseLoan + data.loan.financedFee - data.loan.loanAmount) < 0.011
      && Math.abs(data.loan.fee - data.loan.financedFee - data.loan.feePaidAtClosing) < 0.011
      && typeof data.upfront.excludes === 'string'
      && typeof data.mortgageInsurance?.note === 'string' && Array.isArray(data.notes) && data.notes.every(n => typeof n === 'string');
  }
  async function calculate(token, payload) {
    controller = new AbortController();
    const requestController = controller;
    const timeout = setTimeout(() => requestController.abort(), 12000);
    try {
      const response = await fetch(root.dataset.mortgageApi || '/api/mortgage', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', cache: 'no-store',
        body: JSON.stringify(payload), signal: requestController.signal
      });
      const data = await response.json();
      if (token !== revision) return;
      if (!response.ok) {
        if (response.status === 400) {
          if (data.action === 'enterLenderRate') showState('quote-required', data.error);
          else if (data.field && fields[data.field]) markInvalid($(fields[data.field]), data.error || 'Review your mortgage details.');
          else showState('invalid', data.error || 'Review your mortgage details.');
          emit(); return;
        }
        throw new Error('unavailable');
      }
      if (!validResponse(data, payload)) throw new Error('unsupported response');
      result = data;
      if (data.routing) {
        $('fi-loan-type').value = data.inputs.loanType;
        currentInput = capture();
        routeNote.textContent = data.routing.reason; routeNote.hidden = false;
      }
      renderResult();
    } catch (_) {
      if (token !== revision) return;
      result = null;
      showState('error', 'Calculation unavailable. Your entries are kept here. Please retry.');
      emit();
    } finally {
      clearTimeout(timeout);
      if (controller === requestController) controller = null;
    }
  }
  function refresh(immediate = false) {
    // Invalidate before debounce so a response for an older slider value cannot land.
    revision++;
    clearTimeout(timer);
    controller?.abort(); controller = null;
    result = null;
    currentInput = capture();
    if(!capitalReservesLinked && Object.hasOwn($('fi-emergency-fund').dataset,'manualValue')) $('fi-emergency-fund').value='';
    syncSliders(); syncLabels();
    if (!validate()) { emit(); return; }
    showState('pending', 'Updating your housing estimate…');
    emit();
    const token = revision, payload = clone(currentInput);
    timer = setTimeout(() => calculate(token, payload), immediate ? 0 : 220);
  }
  for (const [key, id] of Object.entries(fields)) {
    $(id).addEventListener(selectors.has(key) || key === 'termYears' ? 'change' : 'input', () => {
      touched = true; if (key === 'homePrice') homeTouched = true;
      if (key === 'loanType') routeNote.hidden = true;
      if (key === 'rateMode') $('fi-interest-rate').value = $('fi-rate-mode').value === 'whatIf' ? result?.inputs.interestRate ?? '' : '';
      refresh();
    });
  }
  for (const name of sliders) {
    $(`fi-${name}-slider`).addEventListener('input', () => {
      touched = true;
      const value = Number($(`fi-${name}-slider`).value);
      if (name === 'down-payment') {
        const price = readNumber($('fi-home-price'));
        if (!(price > 0)) return;
        $('fi-down-payment').value = (price * value / 100).toFixed(2);
      } else $(`fi-${name}`).value = String(value);
      if (name === 'home-price') homeTouched = true;
      if (name === 'emergency-fund') { reserveTouched = true; syncSliders(); emit(); } else refresh();
    });
  }
  $('fi-emergency-fund').addEventListener('input', () => {
    touched = true; reserveTouched = true; syncSliders();
    $('fi-emergency-fund').setAttribute('aria-invalid', String(!$('fi-emergency-fund').checkValidity()));
    emit();
  });
  $('fi-retry').addEventListener('click', () => refresh(true));
  whatIfButton.addEventListener('click', () => {
    setInputs({rateMode:'whatIf', interestRate:result.inputs.interestRate});
    $('fi-cost-details').open = true;
    window.dispatchEvent(new CustomEvent('pcsunited:mortgage-view-request', {detail:{view:'summary',focus:false}}));
    $('fi-interest-rate').focus();
  });
  quoteButton.addEventListener('click', () => {
    setInputs({rateMode:'quote', interestRate:null});
    $('fi-cost-details').open = true;
    window.dispatchEvent(new CustomEvent('pcsunited:mortgage-view-request', {detail:{view:'summary',focus:false}}));
    $('fi-interest-rate').focus();
  });
  for (const button of [fhaButton, fhaSummaryButton]) button.addEventListener('click', () => {
    setInputs({loanType:'FHA', rateMode:'planning', interestRate:null, pmiMonthly:null});
    routeNote.textContent = 'Showing an FHA alternative with its own estimated rate and mortgage insurance. This is not a loan approval or a claim that FHA is cheaper.'; routeNote.hidden = false;
  });

  function setInputs(values = {}) {
    if (Object.hasOwn(values,'interestRate') && !Object.hasOwn(values,'rateMode')) $('fi-rate-mode').value = values.interestRate === null ? 'planning' : 'quote';
    if (Object.hasOwn(values,'loanType')) routeNote.hidden = true;
    for (const [key,id] of Object.entries(fields)) {
      if (Object.hasOwn(values,key)) $(id).value = values[key] === null ? '' : String(values[key]);
    }
    if (Object.hasOwn(values,'emergencyFund')) { $('fi-emergency-fund').value = values.emergencyFund ?? ''; reserveTouched = true; }
    touched = true; homeTouched = true; refresh(true);
  }
  function renderLinkedReserves() {
    const field=$('fi-emergency-fund');
    field.value=capitalReserves??'';
    field.disabled=false; field.readOnly=true;
    field.placeholder='Not entered in Financial Utility';
    $('fi-emergency-fund-slider').disabled=true;
    field.closest('.fi-field').querySelector('.fi-hint').textContent='Current savings & reserves from Financial Utility, before purchase costs. Edit the balance there. Summary shows cash remaining after your down payment, closing and moving costs.';
  }
  function setCapitalReserves(value) {
    if (value !== null && !(typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000000)) return;
    if ((!capitalReservesLinked && value === null) || (capitalReservesLinked && value === capitalReserves)) return;
    capitalReservesLinked = true; capitalReserves = value;
    $('fi-cash-available').value = value ?? '';
    $('fi-cash-available').readOnly = true;
    $('fi-cash-available').setAttribute('aria-describedby',cashSource.id);
    cashSource.hidden = false;
    cashSource.textContent = 'Linked to Total Savings, Investments & Reserves in Financial Utility. Edit the balance there; purchase and moving costs are deducted here once.';
    // Do not turn an old manual after-closing amount into a second source of cash.
    reserveTouched = false;
    renderLinkedReserves();
    refresh(true);
  }
  // Existing hosts can consume events and this in-memory API. No financial data is persisted.
  const api = Object.freeze({ version: '1.5.1', getInputs: handoff, setInputs, setCapitalReserves,
    refresh: () => refresh(true), refreshAndEmit: () => refresh(true), refreshMortgageEstimate: () => refresh(true),
    getBasicBrain: () => basicBrain ? clone(basicBrain) : null,
    getComp: () => comp ? clone(comp) : null, getMarketIntent: () => market ? clone(market) : null,
    hasUserInteracted: () => touched, markUserInteraction: () => { touched = true; },
    saveHandoff: () => { emit(); return handoff(); }
  });
  window.PCSU_FINANCIAL_INPUT_PANEL = api;
  window.PCSUnitedMilitaryMortgage = api;
  ['pcsunited:basicbrain-updated','pcsunited:profile-ready','pcsunited:bridge-ready'].forEach(name => window.addEventListener(name, event => {
    if (!civilian && event.detail && typeof event.detail === 'object') basicBrain = clone(event.detail);
  }));
  ['pcsunited:compensation-ready','pcsunited:compensation-preview-ready'].forEach(name => window.addEventListener(name, event => {
    if (!civilian && event.detail && typeof event.detail === 'object') comp = clone(event.detail);
  }));
  window.addEventListener('pcsunited:market-panel-ready', event => {
    if(civilian)return;
    market = event.detail && typeof event.detail === 'object' ? clone(event.detail) : null;
    const price = market?.suggestedHomePrice ?? market?.typicalBuy ?? market?.medianList;
    if (!homeTouched && typeof price === 'number' && Number.isFinite(price) && price > 0 && price <= 10000000) {
      $('fi-home-price').value = price.toFixed(2); refresh();
    }
  });
  refresh(true);
})();
