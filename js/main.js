// The Circular Business Check's screens: keeps track of what the person has chosen, moves between
// the eight steps, updates every screen when anything changes, saves the plan,
// and handles the downloads.

import { oneItem, presetStress, MONTHS, FUNDING_ROUTES } from "./model.js";
import { sectors, questions, wordsFor } from "./sectors.js";
import { roundedPounds, signedPounds, pounds, count, yearAndMonth, shareInWords, percent, when } from "./format.js";
import { drawCashChart } from "./chart.js";
import { readyCheck } from "./ready.js";
import { overview, reasons } from "./zws.js";
import { calculate, routeNames } from "./calc.js";
import { investorSummary, boardSummary, caseWords } from "./summaries.js";
import { saveToBrowser, loadFromBrowser, planFile, readPlanFile, savedWhen } from "./store.js";
import { saveFile, summariesPdf, workbook, warmUp, fileStem } from "./exports.js";
import { SIZES, EXAMPLE_QUIZ, readQuizAnswers, quizWords } from "./quiz.js";

// ---------------------------------------------------------------------------
// Everything the person has chosen or typed
// ---------------------------------------------------------------------------
function freshPlan() {
  const sector = sectors[0];
  // A copy of the typical figures, not the same object. Without the copy,
  // changing a number here would also change the typical figures in sectors.js.
  const figures = { ...sector.figures };
  return {
    sector,
    figures,
    name: "",
    size: "", // one of the ids in SIZES (quiz.js), or "" if not given
    share: 0.2, // 1 in 5 leased
    jump: 0.3, // material prices +30% from year 2
    discountRate: 0.1, // for NPV
    funding: { route: "loan", ownCash: null, loanRate: 0.08, assetRate: 0.08, advance: 0.8 },
    stress: presetStress(figures, "base"), // the "Test it yourself" sliders
    customerProof: false,
    // The three checks banks make on a leasing business (see ready.js)
    customersChecked: false,
    earlyEndCovered: false,
    secondHandMarket: false,
    // Would they go ahead? null until they say. Then { goingAhead: true },
    // or { goingAhead: false, reason: "cash" } with one of the reasons in zws.js.
    decision: null,
  };
}

let plan = freshPlan();
let calc = null; // everything worked out from the plan (see calc.js)
let lights = [];

function byId(id) {
  return document.getElementById(id);
}

// ---------------------------------------------------------------------------
// Saving: the plan as plain data, and back again
// ---------------------------------------------------------------------------
function toState(p) {
  return {
    sectorId: p.sector.id,
    figures: { ...p.figures },
    name: p.name,
    size: p.size,
    share: p.share,
    jump: p.jump,
    discountRate: p.discountRate,
    funding: { ...p.funding },
    stress: { ...p.stress },
    customerProof: p.customerProof,
    customersChecked: p.customersChecked,
    earlyEndCovered: p.earlyEndCovered,
    secondHandMarket: p.secondHandMarket,
    decision: p.decision,
  };
}

// Builds a plan from saved data, keeping only sensible values.
function fromState(state) {
  const p = freshPlan();
  const sector = sectors.find((s) => s.id === state.sectorId);
  if (!sector) throw new Error("That plan is for a kind of business this prototype doesn't have.");
  p.sector = sector;
  p.figures = { ...sector.figures };
  Object.keys(p.figures).forEach(function (key) {
    const value = state.figures && state.figures[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) p.figures[key] = value;
  });
  const number = (value, fallback, low, high) => (typeof value === "number" && Number.isFinite(value) && value >= low && value <= high ? value : fallback);
  p.name = typeof state.name === "string" ? state.name.slice(0, 120) : "";
  p.size = SIZES.some((s) => s.id === state.size) ? state.size : "";
  p.share = number(state.share, p.share, 0.05, 0.5);
  p.jump = number(state.jump, p.jump, 0, 0.6);
  p.discountRate = number(state.discountRate, p.discountRate, 0, 0.5);
  const fu = state.funding || {};
  p.funding = {
    route: FUNDING_ROUTES.includes(fu.route) ? fu.route : p.funding.route,
    ownCash: fu.ownCash === null ? null : number(fu.ownCash, null, 0, 1e9),
    loanRate: number(fu.loanRate, p.funding.loanRate, 0, 0.3),
    assetRate: number(fu.assetRate, p.funding.assetRate, 0, 0.3),
    advance: number(fu.advance, p.funding.advance, 0.1, 1),
  };
  const st = state.stress || {};
  const base = presetStress(p.figures, "base");
  p.stress = {
    leasePrice: number(st.leasePrice, base.leasePrice, -0.3, 0.2),
    stopPaying: number(st.stopPaying, base.stopPaying, 0, 0.5),
    endEarly: number(st.endEarly, base.endEarly, 0, 0.5),
    refurb: number(st.refurb, base.refurb, -0.3, 1),
    returnedValue: number(st.returnedValue, base.returnedValue, -1, 0.5),
  };
  ["customerProof", "customersChecked", "earlyEndCovered", "secondHandMarket"].forEach(function (key) {
    p[key] = state[key] === true;
  });
  const d = state.decision;
  if (d && d.goingAhead === true) p.decision = { goingAhead: true };
  else if (d && d.goingAhead === false && reasons.some((r) => r.id === d.reason)) p.decision = { goingAhead: false, reason: d.reason };
  return p;
}

let autosave = true; // paused while the "Pick up where you left off?" question is unanswered
let saveTimer = null;

function changed() {
  update();
  if (!autosave) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(function () {
    const savedAt = saveToBrowser(toState(plan));
    byId("saveStatus").textContent = savedAt ? "Saved on this device · " + savedWhen(savedAt) : "Not saved: this browser blocks saving. Use Save plan file.";
  }, 400);
}

function usePlan(p, message) {
  plan = p;
  hideQuizNote(); // a different plan, so the quiz answers no longer apply
  buildNumbersForm();
  syncInputs();
  changed();
  if (message) toast(message);
}

// Puts the plan's values into every box, slider and tick box.
function syncInputs() {
  byId("bizName").value = plan.name;
  byId("bizSize").value = plan.size;
  document.querySelectorAll('#sectorChoices input[name="sector"]').forEach(function (input) {
    input.checked = input.value === plan.sector.id;
  });
  byId("share").value = Math.round(plan.share * 100);
  byId("jump").value = Math.round(plan.jump * 100);
  byId("ownCash").value = plan.funding.ownCash === null ? "" : plan.funding.ownCash;
  byId("loanRate").value = +(plan.funding.loanRate * 100).toFixed(2);
  byId("assetRate").value = +(plan.funding.assetRate * 100).toFixed(2);
  byId("advance").value = Math.round(plan.funding.advance * 100);
  byId("discountRate").value = +(plan.discountRate * 100).toFixed(2);
  ["customerProof", "customersChecked", "earlyEndCovered", "secondHandMarket"].forEach(function (key) {
    byId(key).checked = plan[key];
  });
  byId("notNow").setAttribute("aria-pressed", plan.decision !== null && !plan.decision.goingAhead ? "true" : "false");
  syncStressSliders();
}

// ---------------------------------------------------------------------------
// Messages at the bottom of the screen ("Plan file saved", "Undo")
// ---------------------------------------------------------------------------
let toastTimer = null;
function toast(message, action) {
  const box = byId("toast");
  box.innerHTML = "";
  box.append(makeSpan("", message));
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "linkbtn";
    button.textContent = action.label;
    button.addEventListener("click", function () {
      box.hidden = true;
      action.run();
    });
    box.append(button);
  }
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    box.hidden = true;
  }, action ? 8000 : 4000);
}

// ---------------------------------------------------------------------------
// Moving between steps
// ---------------------------------------------------------------------------
const steps = ["business", "numbers", "before-after", "hidden-money", "what-if", "funding", "summary", "zws-overview"];
let currentStep = 0;

function showStep(index, moveFocus) {
  currentStep = index;
  steps.forEach(function (id, i) {
    byId(id).hidden = i !== index;
  });
  document.querySelectorAll("#stepNav button").forEach(function (button, i) {
    if (i === index) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
    button.classList.toggle("done", i < index);
  });
  byId("stepNow").textContent = "Step " + (index + 1) + " of " + steps.length + " · " + document.querySelectorAll("#stepNav .nm")[index].textContent;
  byId("back").disabled = index === 0;
  byId("next").disabled = index === steps.length - 1;
  byId("stepCount").textContent = "Step " + (index + 1) + " of " + steps.length;
  if (steps[index] === "summary" || steps[index] === "before-after") warmUp();

  if (moveFocus) {
    // Put the address in the bar (e.g. #what-if), so a step can be opened directly.
    if (location.hash !== "#" + steps[index]) location.hash = steps[index];
    if (byId("panel").getBoundingClientRect().top < 0) byId("panel").scrollIntoView();
    byId(steps[index]).querySelector("h2").focus({ preventScroll: true });
  }
}

function goTo(stepId) {
  const index = steps.indexOf(stepId);
  if (index >= 0) showStep(index, true);
}

// ---------------------------------------------------------------------------
// Step 1: Your business
// ---------------------------------------------------------------------------
function buildSectorChoices() {
  const box = byId("sectorChoices");
  sectors.forEach(function (sector) {
    const option = document.createElement("label");
    option.className = "option";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "sector";
    input.id = "sector-" + sector.id;
    input.value = sector.id;
    input.checked = sector === plan.sector;
    const name = document.createElement("b");
    name.textContent = sector.name;
    const example = document.createElement("span");
    example.textContent = "e.g. " + sector.items + " at " + pounds(sector.figures.price) + " each";
    option.append(input, name, example);
    box.appendChild(option);
  });
  box.addEventListener("change", function (event) {
    pickSector(event.target.value);
  });
}

function pickSector(id) {
  plan.sector = sectors.find(function (sector) {
    return sector.id === id;
  });
  plan.figures = { ...plan.sector.figures }; // a fresh copy of this sector's typical figures
  plan.stress = presetStress(plan.figures, "base");
  buildNumbersForm();
  syncStressSliders();
  changed();
}

function buildSizeChoices() {
  const select = byId("bizSize");
  SIZES.forEach(function (size) {
    const option = document.createElement("option");
    option.value = size.id;
    option.textContent = size.words;
    select.appendChild(option);
  });
  select.addEventListener("change", function (event) {
    plan.size = event.target.value;
    changed();
  });
}

// Answers picked up from the 2-minute quiz (see quiz.js). Changing the sector
// brings in that sector's typical figures, the same as tapping its card.
function planFromQuiz(p, answers) {
  if (answers.sector && answers.sector !== p.sector) {
    p.sector = answers.sector;
    p.figures = { ...answers.sector.figures };
    p.stress = presetStress(p.figures, "base");
  }
  if (answers.size) p.size = answers.size.id;
  return p;
}

function showQuizNote(answers) {
  byId("quizText").textContent = quizWords(answers).join(" ");
  byId("quizNote").hidden = false;
  byId("quizTry").hidden = true;
}

function hideQuizNote() {
  byId("quizNote").hidden = true;
  byId("quizTry").hidden = false;
}

// ---------------------------------------------------------------------------
// Step 2: Your numbers (the form is built from the questions in sectors.js)
// ---------------------------------------------------------------------------
const units = {
  count: { before: "", after: "a year", scale: 1 },
  pounds: { before: "£", after: "", scale: 1 },
  poundsPerMonth: { before: "£", after: "a month", scale: 1 },
  months: { before: "", after: "months", scale: 1 },
  percent: { before: "", after: "%", scale: 100 },
  feeMonths: { before: "", after: "months' payments", scale: 1 },
};

function shown(question, value) {
  const scale = units[question.unit].scale;
  return scale === 1 ? value : +(value * scale).toFixed(4);
}

function buildNumbersForm() {
  const form = byId("numbersForm");
  form.innerHTML = "";
  questions.forEach(function (group) {
    const fieldset = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = group.group;
    fieldset.appendChild(legend);
    group.fields.forEach(function (question) {
      fieldset.appendChild(buildQuestion(question));
    });
    form.appendChild(fieldset);
  });
  questions.forEach(function (group) {
    group.fields.forEach(showFigureStatus);
  });
}

function buildQuestion(question) {
  const row = document.createElement("div");
  row.className = "q";

  const label = document.createElement("label");
  label.htmlFor = "f-" + question.key;
  label.textContent = wordsFor(question.label, plan.sector);

  const box = document.createElement("div");
  box.className = "money";
  const unit = units[question.unit];
  const input = document.createElement("input");
  input.type = "number";
  input.id = "f-" + question.key;
  input.min = question.min;
  if (question.max !== undefined) input.max = question.max;
  input.step = question.step;
  input.inputMode = "decimal";
  input.value = shown(question, plan.figures[question.key]);
  if (unit.before) box.append(makeSpan("pre", unit.before));
  box.append(input);
  if (unit.after) box.append(makeSpan("post", unit.after));

  const meta = document.createElement("div");
  meta.className = "meta";
  const status = makeSpan("", "");
  status.id = "s-" + question.key;
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "linkbtn small";
  reset.textContent = "Reset";
  reset.id = "r-" + question.key;
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Where's this from?";
  const source = document.createElement("p");
  source.textContent = "Made up for this prototype. " + wordsFor(question.source, plan.sector);
  details.append(summary, source);
  meta.append(status, reset, details);

  const error = document.createElement("p");
  error.className = "error";
  error.id = "e-" + question.key;
  error.hidden = true;

  row.append(label, box, meta, error);

  input.addEventListener("input", function () {
    changeFigure(question, input);
  });
  reset.addEventListener("click", function () {
    input.value = shown(question, plan.sector.figures[question.key]);
    changeFigure(question, input);
    input.focus();
  });

  return row;
}

function makeSpan(className, text) {
  const span = document.createElement("span");
  if (className) span.className = className;
  span.textContent = text;
  return span;
}

// Checks a typed number. Gives back a message if it can't be used, or "" if it's fine.
// value is in the units shown on screen (2 for 2%).
function problemWith(question, value) {
  if (Number.isNaN(value) || value === null) return "Enter a number.";
  if (value < question.min) return "Enter " + question.min + " or more.";
  if (question.max !== undefined && value > question.max) return "Enter " + question.max + " or less.";
  if ((question.key === "leaseMonths" || question.key === "earlyFee") && !Number.isInteger(value)) return "Enter a whole number of months.";
  const f = { ...plan.figures };
  f[question.key] = value / units[question.unit].scale;
  if (f.makeMaterials > f.make) return "Materials can't cost more than making the whole " + plan.sector.item + ".";
  if (f.refurbMaterials > f.refurb) return "New materials can't cost more than the whole refurbish.";
  if (f.lease <= f.upkeep) return "The lease price has to be more than the upkeep.";
  if ((f.stopPaying || 0) + (f.endEarly || 0) > 0.6) return "Customers stopping and ending early can't add up to more than 60% a year.";
  if (f.earlyFee > f.leaseMonths) return "The fee can't be more months than the lease.";
  return "";
}

function changeFigure(question, input) {
  const value = input.value === "" ? NaN : Number(input.value);
  const problem = problemWith(question, value);
  const error = byId("e-" + question.key);
  error.textContent = problem;
  error.hidden = problem === "";
  input.setAttribute("aria-invalid", problem === "" ? "false" : "true");
  if (problem === "") {
    plan.figures[question.key] = value / units[question.unit].scale;
    if (question.key === "stopPaying" || question.key === "endEarly") plan.stress[question.key] = plan.figures[question.key];
    syncStressSliders();
    changed();
    recheckOthers(question);
  }
  showFigureStatus(question);
}

// Some rules link two numbers (materials can't cost more than making the whole thing).
// After a good change, look again at any other box still showing a problem: it may be fine now.
function recheckOthers(changedQuestion) {
  questions.forEach(function (group) {
    group.fields.forEach(function (question) {
      const input = byId("f-" + question.key);
      if (question !== changedQuestion && input.getAttribute("aria-invalid") === "true") {
        changeFigure(question, input);
      }
    });
  });
}

// Shows "Your figure" beside a figure the person has changed. Typical figures show nothing.
function showFigureStatus(question) {
  const changedFigure = plan.figures[question.key] !== plan.sector.figures[question.key];
  const status = byId("s-" + question.key);
  status.textContent = changedFigure ? "Your figure" : "";
  status.className = changedFigure ? "yours" : "";
  byId("r-" + question.key).hidden = !changedFigure;
}

// ---------------------------------------------------------------------------
// Updating every screen
// ---------------------------------------------------------------------------
function update() {
  calc = calculate(plan);
  lights = readyCheck({
    sector: plan.sector,
    figures: plan.figures,
    funding: calc.funding,
    funded: calc.funded,
    ask: calc.ask,
    jump: plan.jump,
    saving: calc.jumpCost.saved,
    worst: calc.cases.worst,
    limits: calc.limits,
    customerProof: plan.customerProof,
    customersChecked: plan.customersChecked,
    earlyEndCovered: plan.earlyEndCovered,
    secondHandMarket: plan.secondHandMarket,
  });

  showWords();
  showHeadline("live");
  showHeadline("big");
  drawCashChart(byId("miniChart"), mainLines(false), 280);
  drawCashChart(byId("bigChart"), mainLines(true));
  showLegend(byId("bigLegend"), mainLines(true));
  showOneItem();
  showCashTable();
  showHiddenMoney();
  showPriceJump();
  showCases();
  showLimits();
  showTest();
  showFunding();
  showReady();
  showSummaries();
  showZwsOverview();
}

function borrowing() {
  return plan.funding.route !== "own";
}

// The lines on the main charts: after interest, and before (dashed) when borrowing.
function mainLines(withLabels) {
  const lines = [{ values: calc.funded.afterInterest, colour: "var(--teal)", main: true, label: withLabels ? (borrowing() ? "After interest" : "Your plan") : "" }];
  if (borrowing()) lines.push({ values: calc.base.gapByMonth, colour: "var(--slate)", dash: "5 4", width: 1.5, label: withLabels ? "Before borrowing costs" : "" });
  return lines;
}

function showLegend(box, lines) {
  box.innerHTML = "";
  lines.forEach(function (line) {
    if (!line.label) return;
    const item = document.createElement("span");
    item.className = "key" + (line.dash ? " dashed" : "");
    item.style.setProperty("--key", line.colour);
    item.textContent = line.label;
    box.append(item);
  });
}

function fundingWords() {
  const route = plan.funding.route;
  if (route === "own") return "paid for with your own cash";
  return "after interest on " + (route === "loan" ? "a bank loan" : "asset finance") + " at " + percent(calc.funding.rate);
}

// Fills in every <span data-words="..."> with the sector's words.
function showWords() {
  const words = {
    sector: plan.sector.name.toLowerCase(),
    item: plan.sector.item,
    items: plan.sector.items,
    share: shareInWords(plan.share),
    fundingNote: fundingWords().charAt(0).toUpperCase() + fundingWords().slice(1) + ".",
    fundingNote2: fundingWords(),
  };
  document.querySelectorAll("[data-words]").forEach(function (span) {
    span.textContent = words[span.dataset.words];
  });
  const percentText = Math.round(plan.share * 100) + "%";
  const inWords = shareInWords(plan.share);
  byId("shareOut").textContent = inWords === percentText ? percentText : percentText + " · " + inWords;
}

function leaseLength(months) {
  return months % 12 === 0 ? months / 12 + "-year" : months + "-month";
}

// The key numbers. prefix is "live" (beside the form) or "big" (step 3).
function showHeadline(prefix) {
  const funded = calc.funded;
  const gain = byId(prefix + "Gain");
  gain.textContent = signedPounds(funded.gain);
  gain.className = "val " + (funded.gain >= 0 ? "pos" : "neg");
  byId(prefix + "GainSub").textContent = borrowing()
    ? "after interest · " + signedPounds(calc.base.gain) + " before"
    : funded.gain >= 0 ? "more cash than today" : "less cash than today";

  if (funded.dip < 0) {
    byId(prefix + "Dip").textContent = roundedPounds(-funded.dip);
    byId(prefix + "DipSub").textContent = "below today, in " + when(funded.dipMonth);
  } else {
    byId(prefix + "Dip").textContent = "None";
    byId(prefix + "DipSub").textContent = "never below today";
  }

  if (funded.levelMonth !== null) {
    const level = yearAndMonth(funded.levelMonth);
    byId(prefix + "Level").textContent = "Year " + level.year;
    byId(prefix + "LevelSub").textContent = "month " + level.month + (plan.funding.route === "loan" ? ", loan repaid" : plan.funding.route === "asset" ? ", after interest" : "");
  } else {
    byId(prefix + "Level").textContent = "Not yet";
    byId(prefix + "LevelSub").textContent = "within 5 years";
  }

  if (prefix === "big") {
    byId("bigInterest").textContent = roundedPounds(funded.interest);
    byId("bigInterestSub").textContent = borrowing() ? routeNames[plan.funding.route].toLowerCase() + " at " + percent(calc.funding.rate) : "own cash: no interest";
  }
}

function showOneItem() {
  const f = plan.figures;
  const one = oneItem(f);
  const item = plan.sector.item;
  let text =
    "Leasing one " + item + " instead of selling it means " + pounds(f.price) + " less cash on the day. " +
    "It wins that back at " + pounds(one.perMonth) + " a month (the " + pounds(f.lease) + " lease price minus " +
    pounds(f.upkeep) + " upkeep). ";
  if (one.monthsToCatchUp <= f.leaseMonths) {
    text += "So it's ahead of selling after " + one.monthsToCatchUp + " months. ";
  } else {
    text += "One lease never quite catches up with selling. It pays once the returned " + item + " is refurbished and leased again. ";
  }
  text +=
    "Over a " + leaseLength(f.leaseMonths) + " lease it makes " + pounds(one.overLease) + ", against " +
    pounds(one.sellingProfit) + " for selling it, and the " + item + " comes back worth about " + pounds(f.returnedValue) + ". " +
    "Lease a few every month and the dip keeps growing until the first leases end.";
  byId("oneItemText").textContent = text;
}

// ---------------------------------------------------------------------------
// The month-by-month table
// ---------------------------------------------------------------------------
let tableByMonth = false;

function money(v) {
  const rounded = Math.round(v);
  if (rounded === 0) return "£0";
  return (rounded < 0 ? "−" : "") + "£" + Math.abs(rounded).toLocaleString("en-GB");
}

function showCashTable() {
  const rows = calc.base.rows;
  const funded = calc.funded;
  const cols = [
    { head: "Leases started", key: "leasesStarted", kind: "count" },
    { head: "On lease at end", key: "onLease", kind: "end" },
    { head: "Sales", key: "salesIncome" },
    { head: "Lease payments", key: "leaseIncome" },
    { head: "Early-ending fees", key: "feeIncome" },
    { head: "Making", key: "makeCost", out: true },
    { head: "Refurbishing", key: "refurbCost", out: true },
    { head: "Upkeep and admin", key: "upkeepCost", out: true },
    { head: "Cash with leasing", key: "netWith", strong: true },
    { head: "Cash today", key: "netToday" },
    { head: "Difference", key: "difference", strong: true },
    { head: "Interest", key: "interest", out: true },
    { head: "Running total", key: "running", strong: true },
  ];
  const periods = [];
  if (tableByMonth) {
    rows.forEach(function (row, i) {
      periods.push({ label: "Month " + row.month, sub: "year " + Math.ceil(row.month / 12), from: i, to: i });
    });
  } else {
    for (let year = 1; year <= 5; year++) periods.push({ label: "Year " + year, from: (year - 1) * 12, to: year * 12 - 1 });
  }
  periods.push({ label: "5 years", from: 0, to: MONTHS - 1, total: true });

  const value = function (col, from, to) {
    if (col.key === "running") return funded.afterInterest[to];
    if (col.kind === "end") return rows[to].onLease;
    let total = 0;
    for (let i = from; i <= to; i++) total += col.key === "interest" ? funded.interestByMonth[i] : rows[i][col.key];
    return total;
  };

  let html = "<thead><tr><th scope=\"col\">Period</th>";
  cols.forEach(function (col) {
    html += '<th scope="col">' + col.head + "</th>";
  });
  html += "</tr></thead><tbody>";
  periods.forEach(function (period) {
    html += '<tr class="' + (period.total ? "total" : "") + '"><th scope="row">' + period.label + "</th>";
    cols.forEach(function (col) {
      const v = value(col, period.from, period.to);
      let text;
      if (col.kind === "count" || col.kind === "end") text = col.kind === "end" && period.total ? "" : count(v);
      else if (col.key === "running" && period.total) text = money(v);
      else text = money(col.out ? -v : v);
      const neg = !col.kind && (col.out ? v > 0.5 : v < -0.5);
      html += "<td class=\"" + (col.strong ? "strong " : "") + (neg ? "neg" : "") + "\">" + text + "</td>";
    });
    html += "</tr>";
  });
  html += "</tbody>";
  byId("cashTable").innerHTML = html;
}

// ---------------------------------------------------------------------------
// Step 4: hidden money
// ---------------------------------------------------------------------------
function showHiddenMoney() {
  const result = calc.base;
  const f = plan.figures;
  const items = plan.sector.items;
  const onLease = count(result.onLeaseAtEnd);

  byId("hmSigned").textContent = roundedPounds(result.signedIncome, 10);
  byId("hmSignedHow").textContent = "Payments still due on the " + onLease + " " + items + " out on lease.";

  byId("hmSaved").textContent = roundedPounds(result.makingSaved, 10);
  byId("hmSavedHow").textContent =
    result.refurbished > 0
      ? count(result.refurbished) + " returned " + items + " refurbished for " + pounds(f.refurb) + " each, instead of making new ones for " + pounds(f.make) + "."
      : "Nothing yet: the first leases don't end within 5 years.";

  byId("hmLeft").textContent = roundedPounds(result.valueLeft, 10);
  byId("hmLeftHow").textContent = onLease + " " + items + " still out on lease" + (result.inStockAtEnd >= 0.5 ? " or waiting to go out again" : "") + ", each worth about " + pounds(f.returnedValue) + " when it comes back.";

  byId("hmCustomers").textContent = onLease + " " + items;
  byId("hmCustomersHow").textContent = "On " + leaseLength(f.leaseMonths) + " contracts. Steady income that doesn't depend on winning new sales every month.";
}

// ---------------------------------------------------------------------------
// Step 5: what if
// ---------------------------------------------------------------------------
function showPriceJump() {
  const jumpCost = calc.jumpCost;
  const f = plan.figures;
  const pct = Math.round(plan.jump * 100);
  byId("jumpOut").textContent = "+" + pct + "%";
  const biggest = Math.max(jumpCost.extraToday, jumpCost.extraWithLeasing, 1);
  byId("jumpBarToday").style.width = Math.max(1, (jumpCost.extraToday / biggest) * 100) + "%";
  byId("jumpBarWith").style.width = Math.max(1, (jumpCost.extraWithLeasing / biggest) * 100) + "%";
  byId("jumpToday").textContent = roundedPounds(jumpCost.extraToday);
  byId("jumpWith").textContent = roundedPounds(jumpCost.extraWithLeasing);
  byId("jumpVerdict").textContent =
    plan.jump > 0
      ? "Leasing " + shareInWords(plan.share) + " " + plan.sector.items + ", a " + pct + "% jump costs you " + roundedPounds(jumpCost.saved) + " less over 5 years."
      : "Move the slider to test a price jump.";
  byId("jumpWhy").textContent =
    "Why: a refurbished " + plan.sector.item + " needs " + pounds(f.refurbMaterials) + " of new materials. A new one needs " + pounds(f.makeMaterials) + ".";
}

function levelWords(month) {
  return month === null ? "Not within 5 years" : "Year " + yearAndMonth(month).year + ", month " + yearAndMonth(month).month;
}

function showCases() {
  const c = calc.cases;
  byId("casesIntro").textContent = "Your plan is the base case. All three are " + fundingWords() + ".";
  const lines = [
    { values: c.best.funded.afterInterest, colour: "var(--slate)", dash: "5 4", width: 1.5, label: "Best" },
    { values: c.worst.funded.afterInterest, colour: "var(--ochre)", width: 2, label: "Worst" },
    { values: c.base.funded.afterInterest, colour: "var(--teal)", main: true, label: "Base (your plan)" },
  ];
  drawCashChart(byId("casesChart"), lines);
  showLegend(byId("casesLegend"), [lines[2], lines[1], lines[0]]);

  const irrText = (r) => (r.irr === null ? "None" : percent(r.irr));
  const rowsData = [
    ["After 5 years", (k) => signedPounds(c[k].funded.gain)],
    ["Deepest cash dip", (k) => (c[k].funded.dip < 0 ? roundedPounds(-c[k].funded.dip) : "None")],
    ["Level with today", (k) => levelWords(c[k].funded.levelMonth)],
    ["Yearly return (IRR)", (k) => irrText(c[k].returns)],
    ["Value left in " + plan.sector.items, (k) => roundedPounds(c[k].plan.valueLeft, 10)],
  ];
  let html = '<thead><tr><th scope="col"></th><th scope="col">Best</th><th scope="col">Base</th><th scope="col">Worst</th></tr></thead><tbody>';
  rowsData.forEach(function (row) {
    html += '<tr><th scope="row">' + row[0] + "</th>";
    ["best", "base", "worst"].forEach(function (k) {
      html += "<td" + (k === "base" ? ' class="strong"' : "") + ">" + row[1](k) + "</td>";
    });
    html += "</tr>";
  });
  byId("casesTable").innerHTML = html + "</tbody>";
  byId("casesWords").textContent = "Worst: " + caseWords(plan, "worst") + " Best: " + caseWords(plan, "best") + " IRR is before borrowing costs.";
}

function showLimits() {
  const f = plan.figures;
  const l = calc.limits;
  const item = plan.sector.item;
  const rows = [];
  const rateRow = function (label, limit, now) {
    if (!limit) return { label, limit: "Over 60% a year", now: percent(now, 1) + " now", room: 1 };
    if (limit.already) return { label, limit: "Already doesn't pay back", now: percent(now, 1) + " now", room: 0 };
    return { label, limit: "Up to " + percent(limit.value, 1) + " a year", now: percent(now, 1) + " in your plan", room: Math.min(1, limit.value / 0.2) };
  };
  if (l.leasePrice && !l.leasePrice.already) {
    const drop = 1 - l.leasePrice.value / f.lease;
    rows.push({ label: "Lease price", limit: "Can fall to " + pounds(Math.ceil(l.leasePrice.value * 100) / 100) + " a month", now: percent(drop) + " below " + pounds(f.lease), room: Math.min(1, drop / 0.3) });
  } else {
    rows.push({ label: "Lease price", limit: l.leasePrice ? "Already doesn't pay back" : "Any price above the upkeep", now: pounds(f.lease) + " now", room: l.leasePrice ? 0 : 1 });
  }
  rows.push(rateRow("Customers who stop paying", l.stopPaying, f.stopPaying || 0));
  rows.push(rateRow("Leases ended early", l.endEarly, f.endEarly || 0));
  if (l.refurb && !l.refurb.already) {
    const rise = l.refurb.value / f.refurb - 1;
    rows.push({ label: "Cost to refurbish a " + item, limit: "Up to " + pounds(Math.floor(l.refurb.value)), now: percent(rise) + " above " + pounds(f.refurb), room: Math.min(1, rise / 1) });
  } else {
    rows.push({ label: "Cost to refurbish a " + item, limit: l.refurb ? "Already doesn't pay back" : "Over 3 times a new " + item, now: pounds(f.refurb) + " now", room: l.refurb ? 0 : 1 });
  }

  const box = byId("limits");
  box.innerHTML = "";
  rows.forEach(function (row) {
    const line = document.createElement("div");
    line.className = "limit";
    const name = document.createElement("b");
    name.textContent = row.label;
    const meter = document.createElement("div");
    meter.className = "meter";
    const fill = document.createElement("div");
    fill.className = "fill " + (row.room < 0.15 ? "tight" : row.room < 0.4 ? "some" : "lots");
    fill.style.width = Math.max(3, row.room * 100) + "%";
    meter.append(fill);
    line.append(name, makeSpan("lim", row.limit), meter, makeSpan("now", row.now));
    box.append(line);
  });

  const sens = byId("sensitivity");
  sens.innerHTML = "";
  const widest = Math.max.apply(null, calc.sensitivity.map((s) => Math.abs(s.change)).concat([1]));
  calc.sensitivity.slice().sort((a, b) => a.change - b.change).forEach(function (s) {
    const line = document.createElement("div");
    line.className = "hbar";
    const label = makeSpan("", s.label);
    const track = document.createElement("div");
    track.className = "track";
    const fill = document.createElement("div");
    fill.className = "fill " + (s.change < 0 ? "worse" : "better");
    fill.style.width = (Math.abs(s.change) / widest) * 100 + "%";
    track.append(fill);
    line.append(label, track, makeSpan("p", signedPounds(s.change)));
    line.title = "Cash after 5 years: " + signedPounds(s.result);
    sens.append(line);
  });
}

// The "Test it yourself" sliders.
const stressControls = [
  { key: "leasePrice", label: "Lease price", min: -30, max: 20, step: 1, scale: 100, words: (v) => (v === 0 ? "as planned" : (v > 0 ? "+" : "−") + Math.abs(Math.round(v * 100)) + "% (" + pounds(Math.round(plan.figures.lease * (1 + v) * 100) / 100) + ")") },
  { key: "stopPaying", label: "Customers who stop paying, each year", min: 0, max: 15, step: 0.5, scale: 100, words: (v) => percent(v, 1) },
  { key: "endEarly", label: "Leases ended early, each year", min: 0, max: 30, step: 1, scale: 100, words: (v) => percent(v, 1) },
  { key: "refurb", label: "Cost to refurbish", min: -30, max: 100, step: 5, scale: 100, words: (v) => (v === 0 ? "as planned" : (v > 0 ? "+" : "−") + Math.abs(Math.round(v * 100)) + "% (" + pounds(Math.round(plan.figures.refurb * (1 + v))) + ")") },
  { key: "returnedValue", label: "What a returned item is worth", min: -100, max: 50, step: 10, scale: 100, words: (v) => (v === 0 ? "as planned" : (v > 0 ? "+" : "−") + Math.abs(Math.round(v * 100)) + "% (" + pounds(Math.round(plan.figures.returnedValue * (1 + v))) + ")") },
];

function buildStressSliders() {
  const box = byId("stressSliders");
  stressControls.forEach(function (control) {
    const wrap = document.createElement("div");
    wrap.className = "ctrl";
    const top = document.createElement("div");
    top.className = "top";
    const label = document.createElement("label");
    label.htmlFor = "st-" + control.key;
    label.textContent = control.key === "returnedValue" ? "What a returned " + plan.sector.item + " is worth" : control.label;
    label.id = "stl-" + control.key;
    const out = document.createElement("b");
    out.id = "sto-" + control.key;
    top.append(label, out);
    const input = document.createElement("input");
    input.type = "range";
    input.id = "st-" + control.key;
    input.min = control.min;
    input.max = control.max;
    input.step = control.step;
    input.addEventListener("input", function () {
      plan.stress[control.key] = Number(input.value) / control.scale;
      syncStressSliders();
      changed();
    });
    wrap.append(top, input);
    box.append(wrap);
  });
  document.querySelectorAll("[data-preset]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      plan.stress = presetStress(plan.figures, chip.dataset.preset);
      syncStressSliders();
      changed();
    });
  });
}

function syncStressSliders() {
  stressControls.forEach(function (control) {
    const input = byId("st-" + control.key);
    if (!input) return;
    input.value = +(plan.stress[control.key] * control.scale).toFixed(2);
    byId("sto-" + control.key).textContent = control.words(plan.stress[control.key]);
    if (control.key === "returnedValue") byId("stl-" + control.key).textContent = "What a returned " + plan.sector.item + " is worth";
  });
  document.querySelectorAll("[data-preset]").forEach(function (chip) {
    const preset = presetStress(plan.figures, chip.dataset.preset);
    const same = Object.keys(preset).every((key) => Math.abs(preset[key] - plan.stress[key]) < 1e-9);
    chip.setAttribute("aria-pressed", same ? "true" : "false");
  });
}

function showTest() {
  const funded = calc.test.funded;
  const gain = byId("testGain");
  gain.textContent = signedPounds(funded.gain);
  gain.className = "val " + (funded.gain >= 0 ? "pos" : "neg");
  byId("testGainSub").textContent = (borrowing() ? "after interest, " : "") + signedPounds(funded.gain - calc.funded.gain) + " against your plan";
  byId("testDip").textContent = funded.dip < 0 ? roundedPounds(-funded.dip) : "None";
  byId("testDipSub").textContent = funded.dip < 0 ? "in " + when(funded.dipMonth) : "never below today";
  byId("testLevel").textContent = funded.levelMonth === null ? "Not yet" : "Year " + yearAndMonth(funded.levelMonth).year;
  byId("testLevelSub").textContent = funded.levelMonth === null ? "within 5 years" : "month " + yearAndMonth(funded.levelMonth).month;
  byId("testLeft").textContent = roundedPounds(calc.test.plan.valueLeft, 10);
  byId("testLeftSub").textContent = count(calc.test.plan.onLeaseAtEnd + calc.test.plan.inStockAtEnd) + " " + plan.sector.items + " at the end of year 5";
}

// ---------------------------------------------------------------------------
// Step 6: funding and return
// ---------------------------------------------------------------------------
const routeWords = {
  own: "No borrowing. You cover the whole dip yourself.",
  loan: "Borrow as the dip grows, and pay it back as lease income comes in. Interest only on what you've borrowed.",
  asset: "A lender pays for part of each new {item}, and you repay it monthly over the lease, like the lease itself.",
};

function buildRoutes() {
  const box = byId("routes");
  FUNDING_ROUTES.forEach(function (route) {
    const option = document.createElement("label");
    option.className = "option route";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "route";
    input.value = route;
    const name = document.createElement("b");
    name.textContent = routeNames[route];
    const words = makeSpan("rw", "");
    words.id = "rw-" + route;
    const figures = document.createElement("dl");
    figures.id = "rf-" + route;
    option.append(input, name, words, figures);
    box.append(option);
  });
  box.addEventListener("change", function (event) {
    plan.funding.route = event.target.value;
    changed();
  });
}

function showFunding() {
  FUNDING_ROUTES.forEach(function (route) {
    const r = calc.routes[route];
    const input = document.querySelector('#routes input[value="' + route + '"]');
    input.checked = plan.funding.route === route;
    byId("rw-" + route).textContent = wordsFor(routeWords[route], plan.sector);
    const rows = [
      ["Your own cash at the worst point", roundedPounds(r.ownCashNeeded)],
      ["Borrowing at its peak", roundedPounds(r.peakBorrowing)],
      ["Interest over 5 years", roundedPounds(r.interest)],
      ["After 5 years", signedPounds(r.gain)],
      ["Level with today", r.levelMonth === null ? "Not within 5 years" : when(r.levelMonth)],
    ];
    const dl = byId("rf-" + route);
    dl.innerHTML = "";
    rows.forEach(function (row) {
      const dt = document.createElement("dt");
      dt.textContent = row[0];
      const dd = document.createElement("dd");
      dd.textContent = row[1];
      dl.append(dt, dd);
    });
  });

  const funded = calc.funded;
  const ask = calc.ask;
  // The step leads with one big figure (what to ask for, or the cash you'd need); the box under it explains it.
  let bigK, big, bigSub, text;
  if (funded.dip >= 0) {
    bigK = "Funding needed"; big = "None"; bigSub = "leasing never leaves you behind";
    text = "No funding needed: leasing never leaves you behind.";
  } else if (plan.funding.route === "own") {
    bigK = "Your own cash needed"; big = roundedPounds(funded.ownCashNeeded); bigSub = "at the worst point, in " + when(funded.dipMonth);
    text = "No lender needed: you'd cover the whole dip yourself.";
    if (plan.funding.ownCash !== null && plan.funding.ownCash < funded.ownCashNeeded) text += " You've said " + roundedPounds(plan.funding.ownCash) + ", so you'd be " + roundedPounds(funded.ownCashNeeded - plan.funding.ownCash) + " short.";
  } else if (plan.funding.route === "loan") {
    bigK = "Ask a lender for"; big = roundedPounds(ask.withHeadroom); bigSub = "a bank loan or overdraft facility";
    text = "That's the " + roundedPounds(ask.peak) + " you'd borrow at the worst point, plus 20% headroom in case things are slower than planned" +
      (funded.levelMonth !== null ? ". It's all repaid by " + when(funded.levelMonth) + "." : ". It isn't repaid within 5 years.");
  } else {
    bigK = "Ask a lender for, at its peak"; big = roundedPounds(ask.peak); bigSub = "asset finance on " + percent(plan.funding.advance) + " of the cost of each new " + plan.sector.item;
    text = "You'd also need " + roundedPounds(funded.ownCashNeeded) + " of your own cash at the worst point" +
      (plan.funding.ownCash !== null && plan.funding.ownCash < funded.ownCashNeeded ? ", and you've said " + roundedPounds(plan.funding.ownCash) + "." : ".");
  }
  byId("askBigK").textContent = bigK;
  byId("askBig").textContent = big;
  byId("askBigSub").textContent = bigSub;
  byId("askText").textContent = text;

  const r = calc.returns;
  byId("retPayback").textContent = funded.levelMonth === null ? "Not yet" : "Year " + yearAndMonth(funded.levelMonth).year;
  byId("retPaybackSub").textContent = funded.levelMonth === null ? "not within 5 years" : "month " + yearAndMonth(funded.levelMonth).month + (borrowing() ? ", after interest" : "");
  byId("retIrr").textContent = r.irr === null ? "None" : percent(r.irr);
  byId("retIrrSub").textContent = "over 5 years · " + (r.irrWithItems === null ? "none" : percent(r.irrWithItems)) + " counting " + plan.sector.items + " still out";
  byId("retNpv").textContent = roundedPounds(r.npv);
  byId("retNpvSub").textContent = "at " + percent(plan.discountRate) + " a year · " + roundedPounds(r.npvWithItems) + " counting " + plan.sector.items + " still out";
  byId("retMultiple").textContent = r.moneyMultiple === null ? "No dip" : pounds(Math.round(r.moneyMultiple * 100) / 100);
  let how = "IRR and NPV are worked out on the extra cash leasing brings each month over 5 years, before borrowing costs. \"Counting " + plan.sector.items + " still out\" adds what the " +
    count(calc.base.onLeaseAtEnd) + " " + plan.sector.items + " on lease would be worth at the end of year 5.";
  if (borrowing() && r.irr !== null) {
    how += r.irr > calc.funding.rate
      ? " A " + percent(r.irr) + " return is more than the " + percent(calc.funding.rate) + " cost of borrowing, so borrowing to lease adds value."
      : " A " + percent(r.irr) + " return is less than the " + percent(calc.funding.rate) + " cost of borrowing, so borrowing costs more than leasing earns within 5 years.";
  }
  byId("retHow").textContent = how;
}

// A number box in percent (8 for 8%), or pounds. Gives back the value, or null if it can't be used.
function readNumber(input, low, high) {
  if (input.value === "") return null;
  const value = Number(input.value);
  if (Number.isNaN(value) || value < low || value > high) return null;
  return value;
}

function wireFunding() {
  byId("ownCash").addEventListener("input", function (event) {
    const text = event.target.value;
    const value = Number(text);
    const usable = text === "" || (!Number.isNaN(value) && value >= 0);
    byId("ownCashError").hidden = usable;
    event.target.setAttribute("aria-invalid", usable ? "false" : "true");
    if (usable) {
      plan.funding.ownCash = text === "" ? null : value;
      changed();
    }
  });
  [["loanRate", "loanRate", 0, 30], ["assetRate", "assetRate", 0, 30], ["advance", "advance", 10, 100]].forEach(function (item) {
    byId(item[0]).addEventListener("input", function (event) {
      const value = readNumber(event.target, item[2], item[3]);
      event.target.setAttribute("aria-invalid", value === null ? "true" : "false");
      if (value !== null) {
        plan.funding[item[1]] = value / 100;
        changed();
      }
    });
  });
  byId("discountRate").addEventListener("input", function (event) {
    const value = readNumber(event.target, 0, 50);
    event.target.setAttribute("aria-invalid", value === null ? "true" : "false");
    if (value !== null) {
      plan.discountRate = value / 100;
      changed();
    }
  });
}

// ---------------------------------------------------------------------------
// Step 7: ready check and the two summaries
// ---------------------------------------------------------------------------
function showReady() {
  const box = byId("lights");
  box.innerHTML = "";
  lights.forEach(function (light) {
    const row = document.createElement("div");
    row.className = "light";
    const dot = makeSpan("dot " + light.colour, "");
    dot.setAttribute("aria-label", light.colour);
    dot.setAttribute("role", "img");
    const title = document.createElement("b");
    title.textContent = light.title;
    row.append(dot, title, makeSpan("fix", light.text));
    box.appendChild(row);
  });
}

function summaries() {
  return [investorSummary(plan, calc, lights), boardSummary(plan, calc, lights)];
}

function chartLinesForSummaries() {
  return mainLines(true).map(function (line) {
    return { ...line };
  });
}

function renderPaper(box, summary, chartId) {
  box.innerHTML = "";
  const head = document.createElement("div");
  head.className = "ph";
  const h3 = document.createElement("h3");
  h3.textContent = summary.title;
  head.append(h3, makeSpan("dsub", summary.subtitle));
  const biz = document.createElement("p");
  biz.className = "biz";
  biz.textContent = summary.business;
  const date = document.createElement("p");
  date.className = "dsub";
  date.textContent = summary.date + " · Excludes VAT, before tax";
  const dl = document.createElement("dl");
  summary.sections.forEach(function (section) {
    const dt = document.createElement("dt");
    dt.textContent = section.label;
    const dd = document.createElement("dd");
    if (section.table || section.chart) {
      dt.className = "wide";
      dd.className = "wide";
    }
    if (section.table) {
      const table = document.createElement("table");
      table.className = "mini";
      let html = "<thead><tr>";
      section.table.head.forEach(function (cell) {
        html += '<th scope="col">' + escapeHtml(cell) + "</th>";
      });
      html += "</tr></thead><tbody>";
      section.table.rows.forEach(function (row) {
        html += "<tr>" + row.map((cell, i) => (i === 0 ? '<th scope="row">' : "<td>") + escapeHtml(cell) + (i === 0 ? "</th>" : "</td>")).join("") + "</tr>";
      });
      table.innerHTML = html + "</tbody>";
      dd.append(table);
    }
    if (section.text) {
      const p = document.createElement("p");
      p.textContent = section.text;
      if (section.table) p.className = "dsub";
      dd.append(p);
    }
    if (section.list) {
      const ul = document.createElement("ul");
      section.list.forEach(function (item) {
        const li = document.createElement("li");
        li.textContent = item;
        ul.append(li);
      });
      dd.append(ul);
    }
    if (section.chart) {
      const wrap = document.createElement("div");
      wrap.className = "chart small";
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.id = chartId;
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", "Cash compared with carrying on as today, month by month over 5 years");
      wrap.append(svg);
      dd.append(wrap);
      drawCashChart(svg, chartLinesForSummaries(), 200);
    }
    dl.append(dt, dd);
  });
  const foot = document.createElement("p");
  foot.className = "paper-foot";
  foot.textContent = summary.footer;
  box.append(head, biz, date, dl, foot);
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

function showSummaries() {
  const both = summaries();
  renderPaper(byId("paperInvestor"), both[0], "invChart");
  renderPaper(byId("paperBoard"), both[1], "boardChart");
}

function wireTabs() {
  const tabs = [byId("tabInvestor"), byId("tabBoard")];
  const select = function (which) {
    tabs.forEach(function (tab, i) {
      const on = i === which;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
      byId(tab.getAttribute("aria-controls")).hidden = !on;
    });
  };
  tabs.forEach(function (tab, i) {
    tab.addEventListener("click", function () {
      select(i);
    });
    tab.addEventListener("keydown", function (event) {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        const next = (i + 1) % 2;
        select(next);
        tabs[next].focus();
        event.preventDefault();
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Downloads
// ---------------------------------------------------------------------------
function stem() {
  return fileStem(plan.name.trim() !== "" ? plan.name : plan.sector.name + " leasing plan");
}

async function download(kind, button) {
  const old = button.textContent;
  button.disabled = true;
  button.textContent = "Preparing…";
  try {
    if (kind === "pdf") {
      const blob = await summariesPdf(summaries(), chartLinesForSummaries());
      await saveFile(stem() + "-summaries.pdf", blob, "application/pdf");
      toast("Summaries saved as a PDF.");
    } else {
      const blob = await workbook(plan, calc, summaries());
      await saveFile(stem() + "-numbers.xlsx", blob, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      toast("Spreadsheet saved.");
    }
  } catch (error) {
    toast(error && error.message ? error.message : "That download didn't work. Try again.");
  } finally {
    button.disabled = false;
    button.textContent = old;
  }
}

// ---------------------------------------------------------------------------
// Step 8: what ZWS sees (combined results, with this plan added once decided)
// ---------------------------------------------------------------------------
function buildReasonChips() {
  const box = byId("reasonChips");
  reasons.forEach(function (reason) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.dataset.reason = reason.id;
    chip.setAttribute("aria-pressed", "false");
    chip.textContent = reason.label;
    chip.addEventListener("click", function () {
      plan.decision = { goingAhead: false, reason: reason.id };
      changed();
    });
    box.appendChild(chip);
  });
}

// Shows which "Would you go ahead?" buttons are pressed.
function showDecision() {
  const decision = plan.decision;
  const saidNo = byId("notNow").getAttribute("aria-pressed") === "true";
  byId("goAhead").setAttribute("aria-pressed", decision !== null && decision.goingAhead ? "true" : "false");
  byId("whyStop").hidden = !saidNo;
  document.querySelectorAll("#reasonChips .chip").forEach(function (chip) {
    const chosen = decision !== null && !decision.goingAhead && decision.reason === chip.dataset.reason;
    chip.setAttribute("aria-pressed", chosen ? "true" : "false");
  });
}

// One row of a bar chart: label, bar, percentage, and "Includes yours" when it does.
function barRow(row, widest) {
  const line = document.createElement("div");
  line.className = "hbar" + (row.yours ? " is-yours" : "");
  const label = document.createElement("span");
  label.textContent = row.label;
  if (row.yours) label.append(makeSpan("yours", "Includes yours"));
  const track = document.createElement("div");
  track.className = "track";
  const fill = document.createElement("div");
  fill.className = "fill";
  fill.style.width = (row.count / widest) * 100 + "%";
  track.append(fill);
  line.append(label, track, makeSpan("p", row.percent + "%"));
  return line;
}

function showZwsOverview() {
  showDecision();
  const zws = overview(plan.decision);

  byId("zStarted").textContent = count(zws.started);
  byId("zAhead").textContent = zws.wentAheadPercent + "%";
  byId("zTop").textContent = zws.top.label;
  byId("zTopSub").textContent = zws.top.percent + "% of stopped plans";

  const changesBox = byId("zChanges");
  changesBox.innerHTML = "";
  zws.changes.forEach(function (row) {
    changesBox.append(barRow(row, zws.changes[0].count));
  });
  const why = byId("zReasons");
  why.innerHTML = "";
  zws.why.forEach(function (row) {
    why.append(barRow(row, zws.top.count));
  });

  byId("zAction").textContent =
    "What ZWS could do: " + zws.top.percent + "% of stopped plans stop because of “" + zws.top.label.toLowerCase() +
    "”, so " + zws.top.action;

  byId("zYours").hidden = plan.decision === null;
  if (plan.decision === null) {
    byId("zYours").textContent = "";
  } else if (plan.decision.goingAhead) {
    byId("zYours").textContent = "Your plan is included: one more leasing plan, and one more that went ahead. Nothing else about it is shared.";
  } else {
    const reason = reasons.find(function (r) {
      return r.id === plan.decision.reason;
    });
    byId("zYours").textContent = "Your plan is included: one more leasing plan that stopped because “" + reason.label.toLowerCase() + "”. Nothing else about it is shared.";
  }
}

// ---------------------------------------------------------------------------
// Wiring up the buttons, sliders and boxes
// ---------------------------------------------------------------------------
document.querySelectorAll("[data-go]").forEach(function (button) {
  button.addEventListener("click", function () {
    goTo(button.dataset.go);
  });
});
byId("back").addEventListener("click", function () {
  showStep(currentStep - 1, true);
});
byId("next").addEventListener("click", function () {
  showStep(currentStep + 1, true);
});
window.addEventListener("hashchange", function () {
  const index = steps.indexOf(location.hash.slice(1));
  if (index >= 0 && index !== currentStep) showStep(index, false);
});

byId("bizName").addEventListener("input", function (event) {
  plan.name = event.target.value;
  changed();
});
byId("quizExample").addEventListener("click", function () {
  const answers = readQuizAnswers(EXAMPLE_QUIZ);
  usePlan(planFromQuiz(plan, answers));
  showQuizNote(answers);
});
byId("share").addEventListener("input", function (event) {
  plan.share = Number(event.target.value) / 100;
  changed();
});
byId("jump").addEventListener("input", function (event) {
  plan.jump = Number(event.target.value) / 100;
  changed();
});
["customerProof", "customersChecked", "earlyEndCovered", "secondHandMarket"].forEach(function (key) {
  byId(key).addEventListener("change", function (event) {
    plan[key] = event.target.checked;
    changed();
  });
});
byId("goAhead").addEventListener("click", function () {
  byId("notNow").setAttribute("aria-pressed", "false");
  plan.decision = { goingAhead: true };
  changed();
});
byId("notNow").addEventListener("click", function () {
  // Show the reasons. The plan only counts once a reason is tapped.
  byId("notNow").setAttribute("aria-pressed", "true");
  if (plan.decision !== null && plan.decision.goingAhead) plan.decision = null;
  changed();
});

byId("byYear").addEventListener("click", function () {
  tableByMonth = false;
  byId("byYear").setAttribute("aria-pressed", "true");
  byId("byMonth").setAttribute("aria-pressed", "false");
  showCashTable();
});
byId("byMonth").addEventListener("click", function () {
  tableByMonth = true;
  byId("byYear").setAttribute("aria-pressed", "false");
  byId("byMonth").setAttribute("aria-pressed", "true");
  showCashTable();
});
document.querySelectorAll("[data-download]").forEach(function (button) {
  button.addEventListener("click", function () {
    download(button.dataset.download, button);
  });
});

// Saving and opening plans
byId("savePlanFile").addEventListener("click", async function () {
  try {
    await saveFile(stem() + "-plan.json", planFile(toState(plan)), "application/json");
    toast("Plan file saved. Open it here any time with Open plan file.");
  } catch (error) {
    toast(error.message);
  }
});
// The Plan file menu closes after a choice, a click elsewhere, or Escape.
const planMenu = document.querySelector(".planmenu");
planMenu.addEventListener("click", function (event) {
  if (event.target.closest(".menu button")) planMenu.open = false;
});
planMenu.addEventListener("change", function () {
  planMenu.open = false;
});
document.addEventListener("click", function (event) {
  if (planMenu.open && !planMenu.contains(event.target)) planMenu.open = false;
});
document.addEventListener("keydown", function (event) {
  if (event.key === "Escape" && planMenu.open) {
    planMenu.open = false;
    planMenu.querySelector("summary").focus();
  }
});

byId("openPlanFile").addEventListener("change", function (event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = "";
  if (!file) return;
  file.text().then(function (text) {
    const data = readPlanFile(text);
    const before = toState(plan);
    autosave = true;
    byId("resume").hidden = true;
    usePlan(fromState(data.plan));
    toast("Opened the plan saved " + savedWhen(data.savedAt) + ".", { label: "Undo", run: () => usePlan(fromState(before)) });
  }).catch(function (error) {
    toast(error.message || "That file couldn't be opened.");
  });
});
byId("newPlan").addEventListener("click", function () {
  const before = toState(plan);
  autosave = true;
  byId("resume").hidden = true;
  usePlan(freshPlan());
  goTo("business");
  toast("New plan started with typical figures.", { label: "Undo", run: () => usePlan(fromState(before)) });
});

// ---------------------------------------------------------------------------
// Start: build the forms, work everything out, and open the right step
// ---------------------------------------------------------------------------
// Came from the 2-minute quiz? Use its answers before anything is drawn.
// Nothing is saved yet, so a plan saved on this device is still offered below.
const quizAnswers = readQuizAnswers(location.search);
if (quizAnswers) plan = planFromQuiz(plan, quizAnswers);

buildSectorChoices();
buildSizeChoices();
buildReasonChips();
buildNumbersForm();
buildStressSliders();
buildRoutes();
wireFunding();
wireTabs();
syncInputs();
update();
if (quizAnswers) showQuizNote(quizAnswers);

// Offer to reopen a plan saved in this browser. Until the person answers, nothing is saved,
// so opening the page never overwrites a saved plan.
const saved = loadFromBrowser();
if (saved && saved.plan && JSON.stringify(saved.plan) !== JSON.stringify(toState(freshPlan()))) {
  try {
    const savedPlan = fromState(saved.plan);
    autosave = false;
    byId("resumeText").textContent = "Your plan from " + savedWhen(saved.savedAt) + (savedPlan.name ? " for " + savedPlan.name : "") + " is saved on this device.";
    byId("resume").hidden = false;
    byId("saveStatus").textContent = "";
    byId("resumeYes").addEventListener("click", function () {
      autosave = true;
      byId("resume").hidden = true;
      usePlan(savedPlan, "Your saved plan is open.");
    });
    byId("resumeNo").addEventListener("click", function () {
      autosave = true;
      byId("resume").hidden = true;
      byId("saveStatus").textContent = "";
    });
  } catch (error) {
    // A saved plan that can't be read is ignored.
  }
} else {
  byId("saveStatus").textContent = "";
}

const startStep = steps.indexOf(location.hash.slice(1));
showStep(startStep >= 0 ? startStep : 0, false);
