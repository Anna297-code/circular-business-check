// Works out everything the screens and downloads show, from what the person has chosen.
// Every screen, the summaries, the PDF and the spreadsheet use this one result,
// so they can never disagree.

import {
  runPlan, priceJumpCost, applyFunding, returns, stressed, presetStress,
  breakEvens, sensitivity, FUNDING_ROUTES,
} from "./model.js";
import { roundUp } from "./format.js";

export const HEADROOM = 0.2; // ask a lender for 20% more than the peak, in case things are slower

export const routeNames = {
  own: "Own cash only",
  loan: "Bank loan or overdraft",
  asset: "Asset finance",
};

// The funding settings for one route.
export function fundingFor(plan, route) {
  const which = route || plan.funding.route;
  return {
    route: which,
    ownCash: plan.funding.ownCash,
    rate: which === "asset" ? plan.funding.assetRate : which === "loan" ? plan.funding.loanRate : 0,
    advance: plan.funding.advance,
  };
}

// One case (base, best, worst or the person's own test), worked out in full.
function oneCase(plan, stress, funding) {
  const figures = stressed(plan.figures, stress);
  const result = runPlan(figures, plan.share, 0);
  return {
    stress,
    figures,
    plan: result,
    funded: applyFunding(result, figures, funding),
    returns: returns(result, plan.discountRate),
  };
}

export function calculate(plan) {
  const f = plan.figures;
  const funding = fundingFor(plan);
  const base = runPlan(f, plan.share, 0);
  const funded = applyFunding(base, f, funding);

  const routes = {};
  FUNDING_ROUTES.forEach(function (route) {
    routes[route] = applyFunding(base, f, fundingFor(plan, route));
  });

  const cases = {
    best: oneCase(plan, presetStress(f, "best"), funding),
    base: oneCase(plan, presetStress(f, "base"), funding),
    worst: oneCase(plan, presetStress(f, "worst"), funding),
  };

  // What to ask a lender for: the peak borrowing, plus headroom, rounded up to £5,000.
  const ask = {
    peak: funded.peakBorrowing,
    withHeadroom: funded.peakBorrowing > 0 ? roundUp(funded.peakBorrowing * (1 + HEADROOM), 5000) : 0,
    ownCash: funded.ownCashNeeded,
  };

  return {
    funding,
    base,
    funded,
    routes,
    returns: returns(base, plan.discountRate),
    jumpCost: priceJumpCost(f, plan.share, plan.jump),
    cases,
    test: oneCase(plan, plan.stress, funding),
    limits: breakEvens(f, plan.share, funding),
    sensitivity: sensitivity(f, plan.share, funding, cases.worst.stress),
    ask,
  };
}
