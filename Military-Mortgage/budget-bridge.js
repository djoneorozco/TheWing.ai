/* Trusted host transport: current results out, reported purchase funds in. */
(() => {
  'use strict';
  const allowed = origin => ['https://pcs-united-com.webflow.io','https://pcsunited.com','https://www.pcsunited.com','https://orozcorealty.webflow.io','https://theorozcorealty.com','https://www.theorozcorealty.com','https://theorozcorealty.netlify.app'].includes(origin)
    || /^https:\/\/deploy-preview-\d+--theorozcorealty\.netlify\.app$/.test(origin)
    || (origin===location.origin && /^https:\/\/(?:thewing|deploy-preview-\d+--thewing)\.netlify\.app$/.test(origin))
    || (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname));
  let origin = null, reserveRevision = -1;
  try { const ref = new URL(document.referrer).origin; if (allowed(ref)) origin = ref; } catch (_) {}
  function send() {
    if (!origin || parent === window) return;
    const snapshot = window.PCSUnitedMilitaryMortgage?.getInputs();
    parent.postMessage({source:'pcsu-mortgage-budget',version:1,type:'pcsu:mortgage-budget-state',snapshot:snapshot || null}, origin);
  }
  window.addEventListener('pcsunited:financial-input-updated', send);
  window.addEventListener('message', event => {
    if (event.source !== parent || !allowed(event.origin) || event.data?.source !== 'pcsu-finance-host'
      || event.data.version !== 1) return;
    const d=event.data;
    if (d.type === 'pcsu:reserves-context') {
      if (!Number.isInteger(d.revision) || d.revision <= reserveRevision) return;
      const value=d.capitalReservesTotal;
      if (value !== null && !(typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000000)) return;
      reserveRevision=d.revision;
      window.PCSUnitedMilitaryMortgage?.setCapitalReserves?.(value);
      return;
    }
    if (d.type !== 'pcsu:mortgage-budget-request') return;
    origin = event.origin; send();
  });
  send();
  if (origin && parent !== window) parent.postMessage({source:'pcsu-mortgage-budget',version:1,type:'pcsu:reserves-request'},origin);
})();

