// The "Are you ready?" check: what an investor or lender will look for, and how this plan does.
// Lights 6 to 8 come from what banks weigh up before lending to a leasing business
// (FinanCE, "Money Makes the World Go Round", 2016, page 53).
// Each light is "green", "amber" or "red". Anything not green also says what's
// missing, and that goes into the summaries' "Still to show" line.

import { pounds, roundedPounds, percent, when } from "./format.js";
import { wordsFor } from "./sectors.js";

// check: everything the check needs (see showReady() in main.js)
//   sector, figures, funding, funded, ask, jump, saving, worst, limits,
//   customerProof, customersChecked, earlyEndCovered, secondHandMarket
export function readyCheck(check) {
  const sector = check.sector;
  const figures = check.figures;
  const funded = check.funded;
  const funding = check.funding;
  const lights = [];
  const dip = -funded.dip;
  const ownCash = funding.ownCash;

  // 1. How the cash dip is paid for
  const title1 = "How the dip is paid for";
  if (dip <= 0) {
    lights.push({ colour: "green", title: title1, text: "There's no dip: leasing never leaves you behind." });
  } else if (funding.route === "own") {
    if (ownCash === null) {
      lights.push({
        colour: "amber",
        title: title1,
        text: "About " + roundedPounds(dip) + " at the worst point, in " + when(funded.dipMonth) + ". Fix this: on the Funding step, say how much of your own cash you can put in, or choose a loan or asset finance.",
        missing: "How the " + roundedPounds(dip) + " dip will be paid for",
      });
    } else if (ownCash >= funded.ownCashNeeded) {
      lights.push({ colour: "green", title: title1, text: "Your " + roundedPounds(ownCash) + " of own cash covers the " + roundedPounds(dip) + " dip." });
    } else {
      lights.push({
        colour: "red",
        title: title1,
        text: "You'd be " + roundedPounds(funded.ownCashNeeded - ownCash) + " short at the worst point. Fix this: borrow the rest (see the Funding step), or lease a smaller share.",
        missing: "Funding for " + roundedPounds(funded.ownCashNeeded - ownCash) + " of the dip",
      });
    }
  } else {
    const lender = funding.route === "asset" ? "Asset finance" : "A bank loan";
    const lenderPart = lender + " of up to " + roundedPounds(check.ask.peak) + " at " + percent(funding.rate) + " a year";
    if (funded.ownCashNeeded < 1 || (ownCash !== null && ownCash >= funded.ownCashNeeded)) {
      const ownPart = funded.ownCashNeeded >= 1 ? ", plus " + roundedPounds(funded.ownCashNeeded) + " of your own cash," : "";
      lights.push({
        colour: "green",
        title: title1,
        text: lenderPart + ownPart + " covers it, with " + roundedPounds(funded.interest) + " of interest over 5 years." +
          (funding.route === "loan" ? " Ask for " + roundedPounds(check.ask.withHeadroom) + " to leave room in case things are slower." : ""),
      });
    } else if (ownCash === null) {
      lights.push({
        colour: "amber",
        title: title1,
        text: lenderPart + " covers part of it. You'd also need about " + roundedPounds(funded.ownCashNeeded) + " of your own cash. Fix this: on the Funding step, say how much you can put in.",
        missing: "Where " + roundedPounds(funded.ownCashNeeded) + " of own cash comes from",
      });
    } else {
      lights.push({
        colour: "red",
        title: title1,
        text: "With " + lender.toLowerCase() + ", you'd still be " + roundedPounds(funded.ownCashNeeded - ownCash) + " short of own cash at the worst point. Fix this: choose a bank loan, or lease a smaller share.",
        missing: "Funding for " + roundedPounds(funded.ownCashNeeded - ownCash) + " of the dip",
      });
    }
  }

  // 2. Does it pay back within the 5 years, after interest?
  if (funded.levelMonth === null) {
    lights.push({
      colour: "red",
      title: "Pays back within 5 years",
      text: "Not after interest. Fix this: try a higher lease price, a cheaper refurbish, more of your own cash, or cheaper funding.",
      missing: "A way to pay back within 5 years",
    });
  } else {
    lights.push({ colour: "green", title: "Pays back within 5 years", text: "Level with today in " + when(funded.levelMonth) + ", after interest, then ahead." });
  }

  // 3. Has it been tested against things going wrong?
  const worst = check.worst;
  const worstText = "In the worst case, it's " + (worst.funded.gain >= 0 ? "still " + roundedPounds(worst.funded.gain) + " ahead" : roundedPounds(-worst.funded.gain) + " behind") + " after 5 years.";
  if (check.jump > 0) {
    lights.push({
      colour: "green",
      title: "Risks tested",
      text: "Material prices up " + Math.round(check.jump * 100) + "% from year 2: leasing saves " + roundedPounds(check.saving) + " of the extra cost. " + worstText,
    });
  } else {
    lights.push({
      colour: "amber",
      title: "Risks tested",
      text: worstText + " Fix this: also test a material price jump on the What if step.",
      missing: "A price-jump test",
    });
  }

  // 4. Is the value of returned items backed up?
  if (figures.returnedValue === sector.figures.returnedValue) {
    lights.push({
      colour: "red",
      title: wordsFor("What a returned {item} is worth", sector),
      text: wordsFor("You're using the typical " + pounds(figures.returnedValue) + ". Fix this: say what a returned {item} sells for, and how you know.", sector),
      missing: wordsFor("Evidence for what a returned {item} is worth", sector),
    });
  } else {
    lights.push({
      colour: "green",
      title: wordsFor("What a returned {item} is worth", sector),
      text: "Your own figure: " + pounds(figures.returnedValue) + ". Be ready to say how you know.",
    });
  }

  // 5. Do customers actually want to lease?
  if (check.customerProof) {
    lights.push({ colour: "green", title: "Proof customers want it", text: "You have a trial or letters of interest from customers." });
  } else {
    lights.push({
      colour: "amber",
      title: "Proof customers want it",
      text: "Fix this: get a trial or letters of interest from 2–3 customers, then tick the box below.",
      missing: "Proof customers want to lease",
    });
  }

  const limits = check.limits || {};
  // what: "of customers stop paying" or "of leases end early"
  const tipping = function (limit, what) {
    if (!limit) return "It would still pay back within 5 years even if 60% " + what + " each year.";
    if (limit.already) return "It doesn't pay back within 5 years even now.";
    return "It still pays back within 5 years if up to " + percent(limit.value, 1) + " " + what + " each year.";
  };

  // 6. Will the customers keep paying for the whole lease?
  const stopNow = "Your plan allows for " + percent(figures.stopPaying || 0, 1) + " a year. " + tipping(limits.stopPaying, "of customers stop paying");
  if (check.customersChecked) {
    lights.push({ colour: "green", title: "Customers who'll keep paying", text: "You've checked your customers can keep paying. " + stopNow });
  } else {
    lights.push({
      colour: "amber",
      title: "Customers who'll keep paying",
      text: "Fix this: check your customers can keep paying for the whole lease, for example with a credit check or how they've paid you before. Then tick the box below. " + stopNow,
      missing: "How you know customers will keep paying",
    });
  }

  // 7. What happens if a customer ends a lease early?
  const fee = figures.earlyFee || 0;
  const feeText = fee > 0 ? "Your plan charges " + fee + " month" + (fee === 1 ? "" : "s") + "' payments to end early. " : "Your plan charges no fee to end early. ";
  const earlyNow = feeText + tipping(limits.endEarly, "of leases end early");
  if (check.earlyEndCovered) {
    lights.push({ colour: "green", title: "If a customer ends early", text: "Your contracts say what happens if a customer ends a lease early. " + earlyNow });
  } else {
    lights.push({
      colour: "amber",
      title: "If a customer ends early",
      text: "Fix this: say in your contracts what happens if a customer ends a lease early, for example a minimum term or a fee. Then tick the box below. " + earlyNow,
      missing: "What happens if a customer ends a lease early",
    });
  }

  // 8. Could returned items be sold if things went wrong?
  if (check.secondHandMarket) {
    lights.push({ colour: "green", title: wordsFor("Somewhere to sell returned {items}", sector), text: wordsFor("You know where returned {items} could be sold second-hand.", sector) });
  } else {
    lights.push({
      colour: "amber",
      title: wordsFor("Somewhere to sell returned {items}", sector),
      text: wordsFor("Fix this: find out where you could sell returned {items} second-hand, and roughly for how much. A bank wants to know it could get its money back if things go wrong. Then tick the box below.", sector),
      missing: wordsFor("Where returned {items} could be sold second-hand", sector),
    });
  }

  return lights;
}
