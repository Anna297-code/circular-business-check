// Number checks: the prototype's maths must give the same answers as the walkthrough
// page and the pitch for the made-up furniture maker. If one fails, a number in the
// pitch is wrong, so fix the maths before the pitch.
//
// Since 20 Nov 2026 the headline numbers include interest on a bank loan at 8%.
// Checks 1 to 4 keep the walkthrough's numbers as "before borrowing costs".

import { runPlan, priceJumpCost, oneItem, applyFunding, presetStress, MONTHS } from "./model.js";
import { roundedPounds, signedPounds, pounds, shareInWords, percent } from "./format.js";
import { sectors } from "./sectors.js";
import { overview } from "./zws.js";
import { readyCheck } from "./ready.js";
import { calculate } from "./calc.js";
import { planFile, readPlanFile } from "./store.js";
import { readQuizAnswers, quizWords, EXAMPLE_QUIZ } from "./quiz.js";

const list = document.querySelector("#results");
let failures = 0;

// check(label, test) runs test and shows the label with pass or fail,
// on the page and in the console. If test crashes, it shows the error too.
function check(label, test) {
  let passed = false;
  let problem = "";
  try {
    passed = test() === true;
  } catch (error) {
    problem = " (" + error.name + ": " + error.message + ")";
  }
  if (!passed) failures++;
  console.log(label + ": " + (passed ? "pass" : "fail") + problem);
  const row = document.createElement("li");
  row.className = passed ? "pass" : "fail";
  row.textContent = (passed ? "Pass · " : "Fail · ") + label + problem;
  list.appendChild(row);
}

function heading(text) {
  const row = document.createElement("li");
  row.className = "head";
  row.textContent = text;
  list.appendChild(row);
}

const furniture = sectors[0].figures;
const oneInFive = runPlan(furniture, 0.2);
const loan = { route: "loan", ownCash: null, rate: 0.08, advance: 0.8 };
const asset = { route: "asset", ownCash: null, rate: 0.08, advance: 0.8 };

// The pitch's furniture example as the Circular Business Check opens: 1 in 5 leased, a bank loan at 8%.
function furniturePlan(share = 0.2) {
  const figures = { ...furniture };
  return {
    sector: sectors[0], figures, name: "", share, jump: 0.3, discountRate: 0.1,
    funding: { route: "loan", ownCash: null, loanRate: 0.08, assetRate: 0.08, advance: 0.8 },
    stress: presetStress(figures, "base"),
    customerProof: false, customersChecked: false, earlyEndCovered: false, secondHandMarket: false, decision: null,
  };
}
const headline = calculate(furniturePlan());

heading("Before borrowing costs: the walkthrough's numbers");
check("1. The deepest dip is about £64,200", function () {
  return roundedPounds(oneInFive.dip) === "−£64,200";
});
check("2. The dip is deepest in month 26", function () {
  return oneInFive.dipMonth === 26;
});
check("3. It's level with today again in month 52 (year 5, month 4)", function () {
  return oneInFive.levelMonth === 52;
});
check("4. It's about £32,900 ahead after 5 years", function () {
  return signedPounds(oneInFive.gain) === "+£32,900";
});
check("5. £131,250 of lease income is signed up", function () {
  return roundedPounds(oneInFive.signedIncome, 10) === "£131,250";
});
check("6. £46,000 is saved by refurbishing instead of making", function () {
  return Math.round(oneInFive.makingSaved) === 46000;
});
check("7. About £45,000 of value is left in desks on lease", function () {
  return Math.round(oneInFive.valueLeft) === 45000;
});
check("8. A 30% price jump costs £9,600 less with leasing", function () {
  return Math.round(priceJumpCost(furniture, 0.2, 0.3).saved) === 9600;
});

heading("The headline: with a bank loan at 8% (what the Circular Business Check shows)");
check("9. The deepest dip is about £72,500, in month 29 (year 3, month 5)", function () {
  return roundedPounds(headline.funded.dip) === "−£72,500" && headline.funded.dipMonth === 29;
});
check("10. It's level with today again, loan repaid, in month 56 (year 5, month 8)", function () {
  return headline.funded.levelMonth === 56;
});
check("11. It's about £15,700 ahead after 5 years, after £17,100 of interest", function () {
  return signedPounds(headline.funded.gain) === "+£15,700" && roundedPounds(headline.funded.interest) === "£17,100";
});
check("12. Ask a lender for £90,000: the £72,500 peak plus 20% headroom", function () {
  return headline.ask.withHeadroom === 90000 && roundedPounds(headline.ask.peak) === "£72,500";
});
check("13. Leasing 1 in 10 gives a dip of about £36,300; 1 in 2, about £181,300", function () {
  const tenth = applyFunding(runPlan(furniture, 0.1), furniture, loan);
  const half = applyFunding(runPlan(furniture, 0.5), furniture, loan);
  return roundedPounds(tenth.dip) === "−£36,300" && roundedPounds(half.dip) === "−£181,300";
});
check("14. Asset finance on 80% at 8%: dip about £68,400, level in month 54, £22,300 ahead, £28,100 own cash", function () {
  const a = applyFunding(oneInFive, furniture, asset);
  return roundedPounds(a.dip) === "−£68,400" && a.levelMonth === 54 && signedPounds(a.gain) === "+£22,300" && roundedPounds(a.ownCashNeeded) === "£28,100";
});
check("15. Own cash only gives the walkthrough's numbers, with no interest", function () {
  const own = applyFunding(oneInFive, furniture, { route: "own", ownCash: null, rate: 0, advance: 0.8 });
  return own.interest === 0 && own.levelMonth === 52 && signedPounds(own.gain) === "+£32,900";
});
check("16. The running total after interest is the 5-year result minus the interest", function () {
  let total = 0;
  oneInFive.rows.forEach(function (row) {
    total += row.difference;
  });
  return Math.abs(total - oneInFive.gain) < 0.01 && Math.abs(headline.funded.afterInterest[MONTHS - 1] - (oneInFive.gain - headline.funded.interest)) < 0.01;
});

heading("Returns, cases and limits");
check("17. Yearly return (IRR) is 14%, and 26% counting desks still out; NPV at 10% is about £7,200", function () {
  return percent(headline.returns.irr) === "14%" && percent(headline.returns.irrWithItems) === "26%" && roundedPounds(headline.returns.npv) === "£7,200";
});
check("18. Best case about £36,100 ahead; worst case about £22,900 behind and not level within 5 years", function () {
  return signedPounds(headline.cases.best.funded.gain) === "+£36,100" &&
    signedPounds(headline.cases.worst.funded.gain) === "−£22,900" && headline.cases.worst.funded.levelMonth === null;
});
check("19. It still pays back if the lease price falls to £23.93, or up to 4.9% of customers stop paying each year", function () {
  return pounds(Math.ceil(headline.limits.leasePrice.value * 100) / 100) === "£23.93" && percent(headline.limits.stopPaying.value, 1) === "4.9%";
});
check("20. With nobody stopping or ending early, the month-by-month line matches the walkthrough's maths exactly", function () {
  // The walkthrough's original maths, month by month
  const f = furniture;
  const perMonth = f.perYear / 12;
  const leased = perMonth * 0.2;
  const sold = perMonth - leased;
  let gap = 0;
  for (let month = 1; month <= MONTHS; month++) {
    const returns = month > f.leaseMonths;
    const onLease = leased * Math.min(month, f.leaseMonths);
    const withLeasing = sold * (f.price - f.make) - leased * (returns ? f.refurb : f.make) + onLease * (f.lease - f.upkeep);
    gap += withLeasing - perMonth * (f.price - f.make);
    if (Math.abs(gap - oneInFive.gapByMonth[month - 1]) > 0.001) return false;
  }
  return true;
});
check("21. Customers stopping paying lowers the result, and getting fewer items back lowers it more", function () {
  const some = runPlan({ ...furniture, stopPaying: 0.02 }, 0.2);
  const fewerBack = runPlan({ ...furniture, stopPaying: 0.02, recovered: 0.4 }, 0.2);
  return some.gain < oneInFive.gain && fewerBack.gain < some.gain && some.lost > 0;
});
check("22. An early-ending fee softens the cost of leases ending early", function () {
  const noFee = runPlan({ ...furniture, endEarly: 0.05, earlyFee: 0 }, 0.2);
  const fee = runPlan({ ...furniture, endEarly: 0.05, earlyFee: 3 }, 0.2);
  return fee.gain > noFee.gain;
});

heading("The rest");
check("23. One desk: £22.50 a month, ahead of selling in month 27, £460 over the lease", function () {
  const desk = oneItem(furniture);
  return pounds(desk.perMonth) === "£22.50" && desk.monthsToCatchUp === 27 && desk.overLease === 460;
});
check("24. 0.2 reads as \"1 in 5\" and 0.35 as \"35%\"", function () {
  return shareInWords(0.2) === "1 in 5" && shareInWords(0.35) === "35%";
});
check("25. Changing a copy of the figures doesn't change the typical figures", function () {
  const mine = { ...furniture };
  mine.price = 700;
  return furniture.price === 600;
});
check("26. ZWS overview matches the walkthrough: 412 plans, 23% went ahead, 34% leasing, cash dip 41%", function () {
  const zws = overview(null);
  return zws.started === 412 && zws.wentAheadPercent === 23 && zws.changes[0].percent === 34 &&
    zws.top.label === "Cash dip" && zws.top.percent === 41;
});
check("27. Tapping \"Couldn't cover the cash dip\" adds one plan and one cash-dip reason", function () {
  const zws = overview({ goingAhead: false, reason: "cash" });
  return zws.started === 413 && zws.top.count === 83 && zws.top.yours === true && zws.changes[0].yours === true;
});

// A ready check for the furniture maker, with the three bank checks ticked or not
function bankLights(ticked) {
  const lights = readyCheck({
    sector: sectors[0],
    figures: furniture,
    funding: headline.funding,
    funded: headline.funded,
    ask: headline.ask,
    jump: 0.3,
    saving: 9600,
    worst: headline.cases.worst,
    limits: headline.limits,
    customerProof: false,
    customersChecked: ticked,
    earlyEndCovered: ticked,
    secondHandMarket: ticked,
  });
  return lights.filter(function (light) {
    return light.title === "Customers who'll keep paying" || light.title === "If a customer ends early" ||
      light.title === "Somewhere to sell returned desks";
  });
}
check("28. With the bank boxes unticked, 3 amber lights add 3 things to \"Still to show\"", function () {
  const lights = bankLights(false);
  return lights.length === 3 && lights.every(function (light) {
    return light.colour === "amber" && typeof light.missing === "string";
  });
});
check("29. Ticking the three bank boxes turns those lights green", function () {
  const lights = bankLights(true);
  return lights.length === 3 && lights.every(function (light) {
    return light.colour === "green" && light.missing === undefined;
  });
});
check("30. A plan file opens back up with the same figures", function () {
  const state = { sectorId: "furniture", figures: { ...furniture, lease: 27 }, share: 0.25 };
  const back = readPlanFile(planFile(state)).plan;
  return back.figures.lease === 27 && back.share === 0.25 && back.sectorId === "furniture";
});
check("31. Opening a file that isn't a plan file gives a clear message", function () {
  try {
    readPlanFile("{\"hello\": 1}");
    return false;
  } catch (error) {
    return error.message === "That file isn't a Circular Business Check plan file.";
  }
});

heading("Picking up the 2-minute quiz's answers (added 26 Nov 2026)");
check("32. The example quiz answers pick up office furniture, 10–49 people, and leasing and repair", function () {
  const answers = readQuizAnswers(EXAMPLE_QUIZ);
  const words = quizWords(answers).join(" ");
  return answers.sector.id === "furniture" && answers.size.id === "10-49" &&
    answers.interested.map((p) => p.id).join() === "leasing,repair" &&
    words === "You make office furniture, and 10–49 people work there. You're interested in leasing and repair.";
});
check("33. An address that isn't from the quiz, or has answers it doesn't know, changes nothing", function () {
  const unknown = readQuizAnswers("?from=quiz&sector=boats&size=lots&interested=magic");
  return readQuizAnswers("?sector=furniture") === null && readQuizAnswers("") === null &&
    unknown.sector === null && unknown.size === null && unknown.interested.length === 0;
});

heading("The new name (added 9 Dec 2026)");
check("34. A plan file saved under the old name, \"Circular Business Case Planner\", still opens", function () {
  const oldFile = JSON.stringify({ app: "Circular Business Case Planner", version: 2, plan: { sectorId: "furniture", share: 0.2 } });
  const newFile = planFile({ sectorId: "furniture", share: 0.2 });
  return readPlanFile(oldFile).plan.share === 0.2 && JSON.parse(newFile).app === "Circular Business Check";
});

const total = list.querySelectorAll("li.pass, li.fail").length;
document.querySelector("#summary").textContent =
  failures === 0 ? "All " + total + " checks pass." : failures + " of " + total + " checks fail. Fix these before the pitch.";
