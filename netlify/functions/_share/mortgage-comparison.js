// Comparison consumes completed calculations; it does not select or approve a loan.
import { monthlyPrincipalInterest, round2 } from './mortgage-engine.js';
export function borrowingCosts(result, years) {
  const loan = result.mortgage;
  const months = Math.min(years * 12, loan.termYears * 12);
  const payment = monthlyPrincipalInterest(loan.loanAmount, loan.apr, loan.termYears);
  let balance = loan.loanAmount, interest = 0, mortgageInsurance = 0;
  for (let i = 0; i < months; i++) {
    const charge = balance * loan.apr / 1200;
    interest += charge;
    balance = Math.max(0, balance + charge - payment);
    mortgageInsurance += result.mortgageInsurance?.schedule
      ? result.mortgageInsurance.schedule[i] || 0
      : i < result.totals.pmiMonths ? result.monthly.pmi : 0;
  }
  const loanFees = (result.vaFundingFee || 0) + (result.upfrontMip || 0);
  return {years, months, interest:round2(interest), mortgageInsurance:round2(mortgageInsurance),
    loanFees:round2(loanFees), total:round2(interest+mortgageInsurance+loanFees),
    remainingBalance:round2(balance)};
}
export function summarizeComparison(result, ownershipYears) {
  return {loanType:result.mortgage.loanType, available:true, noteRate:result.mortgage.interestRate,
    rateSource:result.aprSource, monthlyPayment:result.monthly.allIn, mortgageInsurance:result.monthly.pmi,
    insuranceType:result.mortgageInsurance.type, insuranceMonths:result.totals.pmiMonths,
    knownUpfrontCash:result.upfrontKnown.total, cashToClose:result.upfrontKnown.cashToClose,
    horizons:[...new Set([3,5,ownershipYears])].sort((a,b)=>a-b).map(years=>borrowingCosts(result,years)),
    warnings:result.meta.warnings};
}
