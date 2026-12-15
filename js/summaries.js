// The investor summary and the board summary, as plain data.
// The screen and the PDF both draw from this, so they always say the same thing.
//
// Each summary is { title, subtitle, business, date, sections, footer }.
// A section is { label, text } and can also have:
//   table: { head: [...], rows: [[...], ...] }
//   list:  ["...", "..."]
//   chart: true (draw the cash chart here)

import { roundedPounds, signedPounds, pounds, count, percent, when, shareInWords, aOrAn } from "./format.js";
import { routeNames } from "./calc.js";
import { FIGURE_COUNT } from "./sectors.js";
import { SIZES } from "./quiz.js";

const FOOTER = "Prototype. Typical figures are made-up examples. Not financial advice. Not made by or connected to Zero Waste Scotland or CivTech.";

function leaseLength(months) {
  return months % 12 === 0 ? months / 12 + "-year" : months + "-month";
}

function businessName(plan) {
  if (plan.name.trim() !== "") return plan.name.trim();
  const fallback = aOrAn(plan.sector.name.toLowerCase() + " business");
  return fallback.charAt(0).toUpperCase() + fallback.slice(1);
}

// "Holt Furniture · 10–49 people", or just the name if no size was given.
function businessLine(plan) {
  const size = SIZES.find((s) => s.id === plan.size);
  return businessName(plan) + (size ? " · " + size.words : "");
}

function today() {
  return new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

function levelText(month) {
  return month === null ? "Not within 5 years" : when(month).replace("year", "Year");
}

function dipText(funded) {
  return funded.dip < 0 ? roundedPounds(-funded.dip) + " (" + when(funded.dipMonth) + ")" : "None";
}

// "£23.90 a month (4% lower)", or a sentence when it never tips over.
function limitLines(plan, calc) {
  const f = plan.figures;
  const item = plan.sector.item;
  const l = calc.limits;
  const lines = [];
  const pct = function (limit, what) {
    if (!limit) return what + ": it still pays back even at 60% a year";
    if (limit.already) return what + ": it doesn't pay back within 5 years even now";
    return what + ": up to " + percent(limit.value, 1) + " a year";
  };
  if (!l.leasePrice) lines.push("Lease price: it pays back at any price above the upkeep");
  else if (l.leasePrice.already) lines.push("Lease price: it doesn't pay back within 5 years even at " + pounds(f.lease));
  else {
    const drop = 1 - l.leasePrice.value / f.lease;
    lines.push("Lease price: can fall to " + pounds(Math.ceil(l.leasePrice.value * 100) / 100) + " a month (" + percent(drop) + " lower than " + pounds(f.lease) + ")");
  }
  lines.push(pct(l.stopPaying, "Customers who stop paying"));
  lines.push(pct(l.endEarly, "Leases ended early"));
  if (!l.refurb) lines.push("Refurbishing: it pays back even if it costs three times as much as making a new " + item);
  else if (!l.refurb.already) lines.push("Refurbishing: can cost up to " + pounds(Math.floor(l.refurb.value)) + " a " + item + " (now " + pounds(f.refurb) + ")");
  return lines;
}

// The settings behind the worst and best cases, in words.
export function caseWords(plan, which) {
  const items = plan.sector.items;
  if (which === "worst") {
    const s = plan.figures;
    return "Lease price 5% lower, " + percent((s.stopPaying || 0) + 0.02, 1) + " of customers stop paying and " +
      percent((s.endEarly || 0) + 0.05, 1) + " of leases end early each year, refurbishing 20% dearer, returned " + items + " worth half.";
  }
  if (which === "best") return "Lease price 5% higher, refurbishing 10% cheaper, returned " + items + " worth 20% more.";
  return "Your plan, as it stands.";
}

function stillToShow(lights) {
  const missing = lights.filter(function (light) {
    return light.missing;
  }).map(function (light) {
    return light.missing;
  });
  return missing.length > 0 ? missing : ["Nothing flagged by the ready check"];
}

function theAsk(plan, calc) {
  const funded = calc.funded;
  const route = calc.funding.route;
  const rate = percent(calc.funding.rate);
  if (funded.dip >= 0) return "No funding needed: leasing never leaves the business behind.";
  if (route === "own") {
    return "No borrowing. " + roundedPounds(funded.ownCashNeeded) + " of the business's own cash at the worst point (" + when(funded.dipMonth) + ").";
  }
  const ownPart = funded.ownCashNeeded >= 1 ? ", plus " + roundedPounds(funded.ownCashNeeded) + " of the business's own cash" : "";
  if (route === "asset") {
    return "Asset finance of up to " + roundedPounds(calc.ask.peak) + " at about " + rate + " a year (" + percent(plan.funding.advance) +
      " of the cost of each new " + plan.sector.item + ", repaid over each lease)" + ownPart + ".";
  }
  return "A bank loan or overdraft facility of " + roundedPounds(calc.ask.withHeadroom) + " at about " + rate + " a year: the " +
    roundedPounds(calc.ask.peak) + " borrowed at the worst point (" + when(funded.dipMonth) + "), plus 20% headroom" + ownPart + ". " +
    (funded.levelMonth !== null ? "Paid back from lease income by " + when(funded.levelMonth) + "." : "Not paid back within 5 years.");
}

function ownFigures(plan) {
  let own = 0;
  Object.keys(plan.figures).forEach(function (key) {
    if (plan.figures[key] !== plan.sector.figures[key]) own++;
  });
  return own === 0 ? "All " + FIGURE_COUNT + " figures are" : own + " of " + FIGURE_COUNT + " figures are the business's own; the rest are";
}

export function investorSummary(plan, calc, lights) {
  const f = plan.figures;
  const sector = plan.sector;
  const base = calc.base;
  const funded = calc.funded;
  const routeName = routeNames[calc.funding.route];
  const borrowing = calc.funding.route !== "own";
  const r = calc.returns;

  const keyHead = borrowing ? ["", "Before borrowing costs", "With " + routeName.toLowerCase() + " at " + percent(calc.funding.rate)] : ["", "Own cash, no borrowing"];
  const keyRows = [
    ["Cash after 5 years, compared with today", signedPounds(base.gain), signedPounds(funded.gain)],
    ["Deepest cash dip", dipText(base), dipText(funded)],
    ["Level with today again", levelText(base.levelMonth), levelText(funded.levelMonth)],
    ["Interest over 5 years", "£0", roundedPounds(funded.interest)],
  ].map(function (row) {
    return borrowing ? row : [row[0], row[1]];
  });
  if (!borrowing) keyRows.pop();

  const cases = calc.cases;
  const caseRows = [
    ["After 5 years, after interest", signedPounds(cases.best.funded.gain), signedPounds(cases.base.funded.gain), signedPounds(cases.worst.funded.gain)],
    ["Deepest cash dip", dipText(cases.best.funded), dipText(cases.base.funded), dipText(cases.worst.funded)],
    ["Level with today again", levelText(cases.best.funded.levelMonth), levelText(cases.base.funded.levelMonth), levelText(cases.worst.funded.levelMonth)],
  ];

  const irrText = r.irr === null ? "none (it doesn't pay back in 5 years)" : percent(r.irr);
  const irrItems = r.irrWithItems === null ? "none" : percent(r.irrWithItems);
  let returnsText =
    "Yearly return (IRR) on the extra cash leasing brings: " + irrText + " over 5 years, or " + irrItems + " counting the " + sector.items +
    " still out on lease. Worth today (NPV at " + percent(plan.discountRate) + " a year): " + roundedPounds(r.npv) + ", or " + roundedPounds(r.npvWithItems) + " counting them.";
  if (borrowing && r.irr !== null) {
    returnsText += r.irr > calc.funding.rate ? " That's more than the " + percent(calc.funding.rate) + " cost of borrowing." : " That's less than the " + percent(calc.funding.rate) + " cost of borrowing.";
  }

  const valueSource = f.returnedValue === sector.figures.returnedValue ? "typical figure, not yet backed up" : "the business's own figure";
  const secondHand = plan.secondHandMarket ? "Second-hand buyers identified." : "Second-hand buyers not yet identified.";

  return {
    title: "Investor summary",
    subtitle: "Standard circular format · 1 page",
    business: businessLine(plan) + " · makes about " + count(f.perYear) + " " + sector.items + " a year",
    date: today(),
    sections: [
      {
        label: "The proposal",
        text: "Lease " + shareInWords(plan.share) + " " + sector.items + " (about " + count(f.perYear * plan.share) + " a year) on " + leaseLength(f.leaseMonths) +
          " contracts at " + pounds(f.lease) + " a month, instead of selling them for " + pounds(f.price) + ". Refurbish returns and lease them again.",
      },
      { label: "The ask", text: theAsk(plan, calc) },
      { label: "Key numbers", table: { head: keyHead, rows: keyRows }, chart: true },
      { label: "Returns", text: returnsText },
      { label: "Best, base and worst", table: { head: ["", "Best", "Base", "Worst"], rows: caseRows }, text: "Worst: " + caseWords(plan, "worst") + " Best: " + caseWords(plan, "best") },
      { label: "How much can go wrong", text: "One thing at a time, before it stops paying back within 5 years, after interest:", list: limitLines(plan, calc) },
      {
        label: "Security and income",
        text: roundedPounds(base.signedIncome, 10) + " of lease payments still due on " + count(base.onLeaseAtEnd) + " running leases at the end of year 5. " +
          "The " + sector.items + " on lease are worth about " + roundedPounds(base.valueLeft, 10) + " when they come back (" + valueSource + "). " + secondHand,
      },
      {
        label: "Risks tested",
        text: (plan.jump > 0
          ? "Material prices up " + Math.round(plan.jump * 100) + "% from year 2: leasing takes " + roundedPounds(calc.jumpCost.saved) + " less of the hit than carrying on as today. "
          : "No material price jump tested yet. ") + "Customers stopping paying and ending early: see the worst case and the limits above.",
      },
      { label: "Still to show", list: stillToShow(lights) },
      {
        label: "How it's worked out",
        text: "Month-by-month cash for 5 years, compared with carrying on as today. Excludes VAT, before corporation tax, at today's prices. " +
          ownFigures(plan) + " typical figures. Every month is in the spreadsheet download.",
      },
    ],
    footer: FOOTER,
  };
}

export function boardSummary(plan, calc, lights) {
  const f = plan.figures;
  const sector = plan.sector;
  const funded = calc.funded;
  const route = calc.funding.route;
  const worst = calc.cases.worst.funded;
  const l = calc.limits;
  const perMonth = (f.perYear * plan.share) / 12;

  let costs;
  if (funded.dip >= 0) costs = "Nothing: leasing never leaves us behind.";
  else if (route === "own") costs = "Up to " + roundedPounds(-funded.dip) + " less cash at the worst point (" + when(funded.dipMonth) + "), from our own cash.";
  else {
    costs = "Up to " + roundedPounds(-funded.dip) + " less cash at the worst point (" + when(funded.dipMonth) + "). We'd fund it with " +
      (route === "asset" ? "asset finance" : "a bank loan") + " at " + percent(calc.funding.rate) + (funded.ownCashNeeded >= 1 ? " and " + roundedPounds(funded.ownCashNeeded) + " of our own cash" : "") +
      ", costing " + roundedPounds(funded.interest) + " in interest over 5 years.";
  }

  const one = f.lease - f.upkeep;
  const overLease = one * f.leaseMonths - f.make;
  const why =
    "Each leased " + sector.item + " makes " + pounds(overLease) + " over its first lease, against " + pounds(f.price - f.make) + " for selling it, and comes back worth about " +
    pounds(f.returnedValue) + ". After 5 years we'd have " + roundedPounds(calc.base.signedIncome, 10) + " of lease income signed up and " + count(calc.base.onLeaseAtEnd) + " " + sector.items + " still ours" +
    (plan.jump > 0 ? ", and we'd take " + roundedPounds(calc.jumpCost.saved) + " less of the hit if material prices jumped " + Math.round(plan.jump * 100) + "%." : ".");

  const worstWords = caseWords(plan, "worst").replace(/\.$/, "");
  let wrong = "In the worst case (" + worstWords.charAt(0).toLowerCase() + worstWords.slice(1) + "), we'd be " +
    (worst.gain >= 0 ? roundedPounds(worst.gain) + " ahead" : roundedPounds(-worst.gain) + " behind") + " after 5 years.";
  if (l.leasePrice && !l.leasePrice.already) {
    wrong = "The lease price matters most: below " + pounds(Math.ceil(l.leasePrice.value * 100) / 100) + " a month, it doesn't pay back within 5 years. " + wrong;
  }

  const fee = f.earlyFee || 0;
  const needs = [
    "Lease contracts" + (fee > 0 ? " with a fee for ending early (" + fee + " months' payments in this plan)" : " that say what happens if a customer ends early"),
    "Credit checks for customers who lease",
    "Space and people to refurbish about " + count(perMonth) + " " + (Math.round(perMonth) === 1 ? sector.item : sector.items) + " a month from " + when(f.leaseMonths + 1),
    "Monthly billing, and someone to chase late payments",
  ];

  const stopLimit = l.stopPaying && !l.stopPaying.already ? percent(l.stopPaying.value / 2, 1) : null;
  const checkpoint =
    "Review after 12 months. Carry on if the lease price is holding at " + pounds(f.lease) + " a month" +
    (stopLimit ? " and fewer than " + stopLimit + " of customers a year have stopped paying (half of what the plan can take)" : "") +
    ". If not, stop signing new leases: the dip stops growing, and running leases keep paying.";

  let next = "Trial leasing with 3 existing customers";
  if (route === "loan" && funded.dip < 0) next += ", and ask the bank about a " + roundedPounds(calc.ask.withHeadroom) + " facility.";
  else if (route === "asset" && funded.dip < 0) next += ", and ask an asset finance lender to fund " + percent(plan.funding.advance) + " of each new " + sector.item + ".";
  else if (funded.dip < 0) next += ", and set aside " + roundedPounds(funded.ownCashNeeded) + " of our own cash.";
  else next += ".";

  return {
    title: "Board summary",
    subtitle: "For your own directors · 1 page",
    business: businessLine(plan),
    date: today(),
    sections: [
      { label: "The decision", text: "Start leasing " + shareInWords(plan.share) + " " + sector.items + " on " + leaseLength(f.leaseMonths) + " contracts, instead of selling them?" },
      { label: "What it costs us", text: costs },
      {
        label: "When it pays back",
        text: funded.levelMonth !== null
          ? "Level with carrying on as today in " + when(funded.levelMonth) + ", then ahead: " + signedPounds(funded.gain) + " after 5 years" + (route !== "own" ? ", after interest." : ".")
          : "Not within 5 years: " + signedPounds(funded.gain) + " after 5 years" + (route !== "own" ? ", after interest." : "."),
        chart: true,
      },
      { label: "Why it's worth it", text: why },
      { label: "What could go wrong", text: wrong },
      { label: "What we'd need in place", list: needs },
      { label: "Checkpoint", text: checkpoint },
      { label: "Next step", text: next },
      { label: "Still to show", list: stillToShow(lights) },
    ],
    footer: "Excludes VAT, before corporation tax, at today's prices. " + FOOTER,
  };
}
