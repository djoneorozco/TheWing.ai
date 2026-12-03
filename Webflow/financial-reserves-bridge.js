/* PCSU reserves connection v1.0.0. Current assets and after-purchase cash stay distinct. */
(() => {
  'use strict';
  function init() {
    const mortgage = document.getElementById('pcsu-mortgage-frame');
    const budget = document.getElementById('pcsu-budget-frame');
    if ((!mortgage && !budget) || window.PCSUFinancialReservesBridge) return;
    const origin = 'https://thewing.netlify.app';
    let revision = 0;
    function send() {
      // Reserves are independent of whether the monthly income entry is complete.
      const value = window.PCSU_FINANCIAL_INCOME?.getSnapshot?.()?.capitalReservesTotal;
      const amount = typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000000 ? value : null;
      const message = {source:'pcsu-finance-host', version:1, type:'pcsu:reserves-context', revision:++revision, capitalReservesTotal:amount};
      for (const frame of [mortgage,budget]) frame?.contentWindow?.postMessage(message,origin);
    }
    window.addEventListener('pcsu:financial-income-change',send);
    window.addEventListener('message',event => {
      const d=event.data;
      if (event.origin !== origin || d?.version !== 1 || d.type !== 'pcsu:reserves-request') return;
      if ((event.source === mortgage?.contentWindow && d.source === 'pcsu-mortgage-budget') ||
          (event.source === budget?.contentWindow && d.source === 'pcsu-finance')) send();
    });
    for (const frame of [mortgage,budget]) frame?.addEventListener('load',send);
    window.PCSUFinancialReservesBridge = Object.freeze({version:'1.0.0',refresh:send});
    send();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
})();
