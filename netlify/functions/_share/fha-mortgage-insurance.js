// Shared standard FHA forward-purchase premium rules; fractions, not percent points.
const round2 = value => Math.round((Number(value) || 0) * 100) / 100;
export const FHA_UPFRONT_RATE = 0.0175;
const FHA_MIP_BASE_THRESHOLD = 726200;

// Standard FHA forward purchase loans only; no streamline/203(k)/special programs.
// Premium table: HUD Mortgagee Letter 2023-05, Appendix 1.0.
export function fhaPremiumTerms(baseLoan, price, years) {
  const ltv = baseLoan / price;
  const high = baseLoan > FHA_MIP_BASE_THRESHOLD;
  const annualRate = years > 15
    ? (high ? (ltv > 0.95 ? 0.0075 : 0.0070) : (ltv > 0.95 ? 0.0055 : 0.0050))
    : (high ? (ltv > 0.90 ? 0.0065 : ltv > 0.78 ? 0.0040 : 0.0015) : (ltv > 0.90 ? 0.0040 : 0.0015));
  return { annualRate, durationYears: ltv <= 0.90 ? Math.min(11, years) : years };
}

// HUD monthly premium method: first 12 opening balances, cent-rounded interest,
// annual premium rounded before removing financed upfront MIP, then /12.
// https://www.glb.hud.gov/hud-partners/housing-premium-calculation
export function fhaFirstYearMonthlyMip(loan, interestRate, payment, annualRate, financed) {
  if (loan === 0) return 0;
  let balance = loan, sum = balance;
  for (let month = 1; month < 12; month++) {
    const interest = round2(round2(balance * interestRate) / 1200);
    balance = round2(Math.max(0, balance + interest - payment));
    sum += balance;
  }
  let annual = round2(sum / 12 * annualRate);
  if (financed) annual = round2(annual / (1 + FHA_UPFRONT_RATE));
  return round2(annual / 12);
}

// Recompute the premium for each policy year using that year's opening balances.
export function fhaMipSchedule(loan, rate, payment, annualRate, financed, durationYears, termYears) {
  const schedule = [];
  let balance = loan;
  for (let month = 0; month < termYears * 12; month++) {
    if (month % 12 === 0) {
      const premium = month < durationYears * 12
        ? fhaFirstYearMonthlyMip(balance, rate, payment, annualRate, financed) : 0;
      for (let j = 0; j < 12 && month+j < termYears*12; j++) schedule.push(premium);
    }
    const interest = round2(round2(balance * rate) / 1200);
    balance = round2(Math.max(0, balance + interest - payment));
  }
  return schedule;
}
