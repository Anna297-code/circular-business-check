// Downloads: the summaries as a PDF, the numbers as an Excel workbook, and the plan file.
//
// The PDF and Excel libraries (jsPDF and SheetJS) load from cdnjs only when someone
// asks for a download, so the page itself opens fast and works without them.
//
// Saving a file: on the private link the page runs inside claude.ai, which asks the
// viewer before saving (the "downloads" permission). Opened any other way, it uses
// an ordinary browser download.

import { MONTHS } from "./model.js";
import { plainText, percent } from "./format.js";
import { questions, wordsFor } from "./sectors.js";
import { routeNames, HEADROOM } from "./calc.js";
import { caseWords } from "./summaries.js";

const LIBRARIES = {
  jspdf: "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
  autotable: "https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js",
  xlsx: "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js",
};

const loading = {};
function loadScript(url) {
  if (!loading[url]) {
    loading[url] = new Promise(function (resolve, reject) {
      const script = document.createElement("script");
      script.src = url;
      script.onload = resolve;
      script.onerror = function () {
        delete loading[url];
        reject(new Error("Couldn't load the download tools. Check the internet connection and try again."));
      };
      document.head.appendChild(script);
    });
  }
  return loading[url];
}

// Start loading the libraries early (for example when the Summaries step opens).
export function warmUp() {
  loadScript(LIBRARIES.jspdf).then(function () {
    return loadScript(LIBRARIES.autotable);
  }).catch(function () {});
  loadScript(LIBRARIES.xlsx).catch(function () {});
  downloads();
}

let downloadsPromise = null;
function downloads() {
  if (!downloadsPromise) {
    downloadsPromise = window.claude && typeof window.claude.use === "function"
      ? window.claude.use("downloads").catch(function () {
        return null;
      })
      : Promise.resolve(null);
  }
  return downloadsPromise;
}

// Saves a file. Resolves when it's saved; rejects with an Error whose message can be shown.
export async function saveFile(filename, data, type) {
  const capability = await downloads();
  if (capability) {
    try {
      await capability.save({ filename, data });
      return;
    } catch (error) {
      if (error && error.code === "declined") throw new Error("Download cancelled.");
      if (error && error.code === "rate_limited") throw new Error("Another download is waiting for an answer. Try again in a moment.");
      throw new Error("Downloads aren't available here.");
    }
  }
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(function () {
    URL.revokeObjectURL(link.href);
  }, 2000);
}

// "Office furniture business" becomes "office-furniture-business"
export function fileStem(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "plan";
}

// ---------------------------------------------------------------------------
// PDF: the investor summary and the board summary, one A4 page each
// ---------------------------------------------------------------------------
const INK = [22, 32, 29];
const MUTED = [86, 99, 94];
const LINE = [213, 221, 216];
const ACCENT = [14, 107, 92];
const DIP = [163, 98, 26];

export async function summariesPdf(summaries, chartLines) {
  await loadScript(LIBRARIES.jspdf);
  await loadScript(LIBRARIES.autotable);
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  summaries.forEach(function (summary, i) {
    if (i > 0) doc.addPage();
    drawSummary(doc, summary, chartLines);
  });
  return doc.output("blob");
}

function drawSummary(doc, summary, chartLines) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const left = 15;
  const right = pageW - 15;
  const labelW = 34;
  const textX = left + labelW + 4;
  const textW = right - textX;
  const lineH = 3.9;
  let y = 18;

  const newPageIfNeeded = function (needed) {
    if (y + needed > pageH - 18) {
      doc.addPage();
      y = 18;
    }
  };

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(...INK);
  doc.text(plainText(summary.title), left, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text(plainText(summary.subtitle), right, y, { align: "right" });
  y += 7;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  doc.text(plainText(summary.business), left, y);
  y += 4.5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text(plainText(summary.date + " · Prepared with the Circular Business Check (prototype)"), left, y);
  y += 3;
  doc.setDrawColor(...LINE);
  doc.line(left, y, right, y);
  y += 5;

  summary.sections.forEach(function (section) {
    const textLines = section.text ? doc.setFontSize(8.6).splitTextToSize(plainText(section.text), textW) : [];
    const firstBlock = section.table ? 10 : Math.max(textLines.length, 1) * lineH;
    newPageIfNeeded(firstBlock + 4);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.6);
    doc.setTextColor(...MUTED);
    doc.text(doc.splitTextToSize(plainText(section.label.toUpperCase()), labelW), left, y);

    let sectionY = y;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.6);
    doc.setTextColor(...INK);

    if (section.table) {
      doc.autoTable({
        startY: sectionY - 3,
        margin: { left: textX, right: 15 },
        head: [section.table.head.map(plainText)],
        body: section.table.rows.map(function (row) {
          return row.map(plainText);
        }),
        theme: "plain",
        styles: { font: "helvetica", fontSize: 8.2, cellPadding: { top: 1.1, bottom: 1.1, left: 1.5, right: 1.5 }, textColor: INK, lineColor: LINE, lineWidth: { bottom: 0.2 } },
        headStyles: { fontStyle: "bold", textColor: MUTED, fontSize: 7.6 },
        columnStyles: { 0: { cellWidth: 46, textColor: MUTED } },
      });
      sectionY = doc.lastAutoTable.finalY + 2.5;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.6);
      doc.setTextColor(...INK);
    }
    if (textLines.length > 0) {
      if (section.table) {
        doc.setFontSize(7.6);
        doc.setTextColor(...MUTED);
        const small = doc.splitTextToSize(plainText(section.text), textW);
        doc.text(small, textX, sectionY);
        sectionY += small.length * 3.4 + 1;
      } else {
        doc.text(textLines, textX, sectionY);
        sectionY += textLines.length * lineH;
      }
    }
    if (section.list) {
      doc.setFontSize(8.6);
      doc.setTextColor(...INK);
      section.list.forEach(function (item) {
        const lines = doc.splitTextToSize(plainText(item), textW - 4);
        if (sectionY + lines.length * lineH > pageH - 18) {
          doc.addPage();
          sectionY = 18;
        }
        doc.text("•", textX, sectionY);
        doc.text(lines, textX + 4, sectionY);
        sectionY += lines.length * lineH;
      });
    }
    if (section.chart && chartLines) {
      const chartH = 34;
      if (sectionY + chartH > pageH - 18) {
        doc.addPage();
        sectionY = 18;
      }
      drawPdfChart(doc, chartLines, textX, sectionY + 1, textW, chartH);
      sectionY += chartH + 4;
    }
    y = Math.max(y + lineH, sectionY) + 3.2;
  });

  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  const foot = doc.splitTextToSize(plainText(summary.footer), right - left);
  doc.text(foot, left, pageH - 12);
}

function drawPdfChart(doc, lines, x0, y0, w, h) {
  const padLeft = 14;
  const padBottom = 6;
  let high = 10000;
  let low = -10000;
  lines.forEach(function (line) {
    line.values.forEach(function (v) {
      high = Math.max(high, v);
      low = Math.min(low, v);
    });
  });
  const span = high - low;
  high += span * 0.06;
  low -= span * 0.08;
  const x = (month) => x0 + padLeft + (month / MONTHS) * (w - padLeft);
  const y = (v) => y0 + ((high - v) / (high - low)) * (h - padBottom);

  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.2);
  doc.setFontSize(6.8);
  doc.setTextColor(...MUTED);
  for (let year = 1; year <= 5; year++) {
    doc.line(x(year * 12), y0, x(year * 12), y0 + h - padBottom);
    doc.text("Year " + year, x(year * 12 - 6), y0 + h - 1, { align: "center" });
  }
  doc.setLineDashPattern([1, 1], 0);
  doc.line(x(0), y(0), x(MONTHS), y(0));
  doc.setLineDashPattern([], 0);
  doc.text("£0", x(0) - 1.5, y(0) + 1, { align: "right" });

  lines.slice().reverse().forEach(function (line) {
    const colour = line.main ? ACCENT : MUTED;
    doc.setDrawColor(...colour);
    doc.setLineWidth(line.main ? 0.6 : 0.3);
    if (line.dash) doc.setLineDashPattern([1.2, 1], 0);
    let px = x(0);
    let py = y(0);
    line.values.forEach(function (v, i) {
      const nx = x(i + 1);
      const ny = y(v);
      doc.line(px, py, nx, ny);
      px = nx;
      py = ny;
    });
    doc.setLineDashPattern([], 0);
  });

  const main = lines.find((line) => line.main) || lines[0];
  let dip = 0;
  let dipMonth = 0;
  main.values.forEach(function (v, i) {
    if (v < dip) {
      dip = v;
      dipMonth = i + 1;
    }
  });
  doc.setFontSize(7);
  if (dip < 0) {
    doc.setFillColor(...DIP);
    doc.circle(x(dipMonth), y(dip), 0.9, "F");
    doc.setTextColor(...DIP);
    doc.text("-£" + (Math.round(-dip / 100) * 100).toLocaleString("en-GB"), x(dipMonth), y(dip) + 3.6, { align: "center" });
  }
  const end = main.values[MONTHS - 1];
  doc.setTextColor(...(end >= 0 ? ACCENT : DIP));
  doc.text((end >= 0 ? "+£" : "-£") + (Math.round(Math.abs(end) / 100) * 100).toLocaleString("en-GB"), x(MONTHS) - 1, y(end) + (end >= 0 ? -1.6 : 3.4), { align: "right" });

  // Key
  let keyX = x0 + padLeft;
  lines.forEach(function (line) {
    if (!line.label) return;
    doc.setDrawColor(...(line.main ? ACCENT : MUTED));
    doc.setLineWidth(line.main ? 0.6 : 0.3);
    if (line.dash) doc.setLineDashPattern([1.2, 1], 0);
    doc.line(keyX, y0 + 1.5, keyX + 5, y0 + 1.5);
    doc.setLineDashPattern([], 0);
    doc.setTextColor(...MUTED);
    doc.text(plainText(line.label), keyX + 6.5, y0 + 2.4);
    keyX += 8 + doc.getTextWidth(plainText(line.label)) + 4;
  });
}

// ---------------------------------------------------------------------------
// Excel: the numbers behind every screen
// ---------------------------------------------------------------------------
const MONEY = '"£"#,##0;[Red]-"£"#,##0';
const MONEY_P = '"£"#,##0.00';
const WHOLE = "#,##0";
const ONE_DP = "#,##0.0";
const PCT = "0.0%";

export async function workbook(plan, calc, summaries) {
  await loadScript(LIBRARIES.xlsx);
  const XLSX = window.XLSX;
  const wb = XLSX.utils.book_new();
  wb.Props = { Title: "Circular Business Check: " + summaries[0].business, Author: "Circular Business Check (prototype)" };

  XLSX.utils.book_append_sheet(wb, summarySheet(XLSX, summaries[0]), "Investor summary");
  XLSX.utils.book_append_sheet(wb, summarySheet(XLSX, summaries[1]), "Board summary");
  XLSX.utils.book_append_sheet(wb, assumptionsSheet(XLSX, plan, calc), "Assumptions");
  XLSX.utils.book_append_sheet(wb, monthlySheet(XLSX, plan, calc), "Monthly cash");
  XLSX.utils.book_append_sheet(wb, yearlySheet(XLSX, calc), "Yearly cash");
  XLSX.utils.book_append_sheet(wb, fundingSheet(XLSX, plan, calc), "Funding");
  XLSX.utils.book_append_sheet(wb, casesSheet(XLSX, plan, calc), "Cases and limits");

  const data = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

function summarySheet(XLSX, summary) {
  const rows = [[summary.title], [summary.business], [summary.date], []];
  summary.sections.forEach(function (section) {
    if (section.table) {
      rows.push([section.label, section.table.head[0] || ""].concat(section.table.head.slice(1)));
      section.table.rows.forEach(function (row) {
        rows.push([""].concat(row));
      });
      if (section.text) rows.push(["", section.text]);
    } else if (section.text) {
      rows.push([section.label, section.text]);
    }
    if (section.list) {
      section.list.forEach(function (item, i) {
        rows.push([i === 0 && !section.text ? section.label : "", "• " + item]);
      });
    }
    rows.push([]);
  });
  rows.push([summary.footer]);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 24 }, { wch: 60 }, { wch: 22 }, { wch: 22 }, { wch: 22 }];
  return ws;
}

function assumptionsSheet(XLSX, plan, calc) {
  const f = plan.figures;
  const typical = plan.sector.figures;
  const rows = [["Assumptions", "", "", "", ""], ["Figure", "Value", "Unit", "Source", "Where a real version would get it"]];
  const units = { count: "a year", pounds: "£", poundsPerMonth: "£ a month", months: "months", percent: "% a year", feeMonths: "months of payments" };
  questions.forEach(function (group) {
    rows.push([group.group]);
    group.fields.forEach(function (q) {
      const own = f[q.key] !== typical[q.key];
      rows.push([
        wordsFor(q.label, plan.sector).replace("…", "  …"),
        q.unit === "percent" ? { v: f[q.key], t: "n", z: PCT } : { v: f[q.key], t: "n", z: q.unit === "pounds" || q.unit === "poundsPerMonth" ? MONEY_P : WHOLE },
        q.unit === "percent" && q.key === "recovered" ? "%" : units[q.unit],
        own ? "Business's own figure" : "Typical figure, made up for this prototype",
        wordsFor(q.source, plan.sector),
      ]);
    });
  });
  rows.push([]);
  rows.push(["Plan settings"]);
  rows.push(["Share leased instead of sold", { v: plan.share, t: "n", z: "0%" }]);
  rows.push(["Material price jump tested (from month 13)", { v: plan.jump, t: "n", z: "0%" }]);
  rows.push(["Funding route", routeNames[plan.funding.route]]);
  rows.push(["Own cash available", plan.funding.ownCash === null ? "Not said" : { v: plan.funding.ownCash, t: "n", z: MONEY }]);
  rows.push(["Bank loan interest, a year", { v: plan.funding.loanRate, t: "n", z: PCT }]);
  rows.push(["Asset finance interest, a year", { v: plan.funding.assetRate, t: "n", z: PCT }]);
  rows.push(["Asset finance: share of each new item's cost lent", { v: plan.funding.advance, t: "n", z: "0%" }]);
  rows.push(["Headroom added to the peak borrowing", { v: HEADROOM, t: "n", z: "0%" }]);
  rows.push(["Discount rate for NPV, a year", { v: plan.discountRate, t: "n", z: PCT }]);
  rows.push([]);
  rows.push(["Basis: excludes VAT, before corporation tax, at today's prices (no inflation). Month 1 is the first month of leasing. Figures are made up for this prototype."]);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 44 }, { wch: 14 }, { wch: 18 }, { wch: 38 }, { wch: 90 }];
  return ws;
}

// The month-by-month cash flow. Line items are values worked out by the model;
// the totals and running totals are Excel formulas, so they can be checked.
function monthlySheet(XLSX, plan, calc) {
  const base = calc.base;
  const funded = calc.funded;
  const headers = [
    "Month", "Year", "Leases started", "On lease at month end", "Sold", "Made new for leasing", "Refurbished and leased again",
    "Customers who stopped paying", "Leases ended early",
    "Sales £", "Lease payments £", "Early-ending fees £", "Making £", "Refurbishing £", "Upkeep and admin £",
    "Cash with leasing £", "Cash today £", "Difference £", "Running total before borrowing £",
    "Interest £", "Running total after interest £", "Borrowed at month end £",
  ];
  const ws = XLSX.utils.aoa_to_sheet([["Monthly cash: leasing compared with carrying on as today (" + routeNames[plan.funding.route].toLowerCase() + ")"], headers]);
  const first = 3; // Excel row of month 1
  base.rows.forEach(function (row, i) {
    const r = first + i;
    const n = function (v, z) {
      return { t: "n", v: v, z: z };
    };
    const fm = function (formula, v) {
      return { t: "n", f: formula, v: v, z: MONEY };
    };
    const cells = [
      n(row.month, "0"), n(Math.ceil(row.month / 12), "0"),
      n(row.leasesStarted, ONE_DP), n(row.onLease, ONE_DP), n(row.sold, ONE_DP), n(row.madeForLeasing, ONE_DP), n(row.refurbished, ONE_DP),
      n(row.stopped, "0.00"), n(row.endedEarly, "0.00"),
      n(row.salesIncome, MONEY), n(row.leaseIncome, MONEY), n(row.feeIncome, MONEY), n(-row.makeCost, MONEY), n(-row.refurbCost, MONEY), n(-row.upkeepCost, MONEY),
      fm("SUM(J" + r + ":O" + r + ")", row.netWith),
      n(row.netToday, MONEY),
      fm("P" + r + "-Q" + r, row.difference),
      fm(i === 0 ? "R" + r : "S" + (r - 1) + "+R" + r, row.gap),
      n(-funded.interestByMonth[i], MONEY),
      fm(i === 0 ? "R" + r + "+T" + r : "U" + (r - 1) + "+R" + r + "+T" + r, funded.afterInterest[i]),
      n(funded.borrowedByMonth[i], MONEY),
    ];
    XLSX.utils.sheet_add_aoa(ws, [cells], { origin: "A" + r });
  });
  const last = first + MONTHS - 1;
  const totalRow = last + 1;
  const total = ["Total", ""];
  // The value each column adds up to, so the total shows even before Excel recalculates.
  const sumOf = function (pick) {
    return base.rows.reduce(function (t, row, i) {
      return t + pick(row, i);
    }, 0);
  };
  const totals = {
    C: sumOf((row) => row.leasesStarted), E: sumOf((row) => row.sold), F: sumOf((row) => row.madeForLeasing),
    G: sumOf((row) => row.refurbished), H: sumOf((row) => row.stopped), I: sumOf((row) => row.endedEarly),
    J: sumOf((row) => row.salesIncome), K: sumOf((row) => row.leaseIncome), L: sumOf((row) => row.feeIncome),
    M: -sumOf((row) => row.makeCost), N: -sumOf((row) => row.refurbCost), O: -sumOf((row) => row.upkeepCost),
    P: sumOf((row) => row.netWith), Q: sumOf((row) => row.netToday), R: sumOf((row) => row.difference),
    T: -sumOf((row, i) => funded.interestByMonth[i]),
  };
  for (let c = 2; c < headers.length; c++) {
    const col = XLSX.utils.encode_col(c);
    if (totals[col] !== undefined) {
      total.push({ t: "n", f: "SUM(" + col + first + ":" + col + last + ")", v: totals[col], z: col >= "J" ? MONEY : ONE_DP });
    } else {
      total.push("");
    }
  }
  XLSX.utils.sheet_add_aoa(ws, [total], { origin: "A" + totalRow });
  XLSX.utils.sheet_add_aoa(ws, [[], ["Negative amounts are cash going out. Interest is for: " + routeNames[plan.funding.route].toLowerCase() + (plan.funding.route === "own" ? " (no interest)." : " at " + percent(calc.funding.rate) + " a year.")], ["Excludes VAT, before corporation tax, at today's prices. Made-up typical figures unless the Assumptions sheet says otherwise."]], { origin: "A" + (totalRow + 1) });
  ws["!cols"] = headers.map(function (h, i) {
    return { wch: i < 2 ? 7 : Math.min(Math.max(h.length + 2, 12), 22) };
  });
  ws["!freeze"] = { xSplit: 1, ySplit: 2 };
  ws["!views"] = [{ state: "frozen", xSplit: 1, ySplit: 2 }];
  return ws;
}

function yearlySheet(XLSX, calc) {
  const rows = [["Yearly cash: leasing compared with carrying on as today"], ["Year", "Cash with leasing £", "Cash today £", "Difference £", "Interest £", "Running total after interest at year end £", "On lease at year end"]];
  for (let year = 1; year <= 5; year++) {
    const months = calc.base.rows.slice((year - 1) * 12, year * 12);
    const sum = (key) => months.reduce((t, row) => t + row[key], 0);
    const interest = calc.funded.interestByMonth.slice((year - 1) * 12, year * 12).reduce((t, v) => t + v, 0);
    rows.push([
      year,
      { t: "n", v: sum("netWith"), z: MONEY },
      { t: "n", v: sum("netToday"), z: MONEY },
      { t: "n", v: sum("difference"), z: MONEY },
      { t: "n", v: -interest, z: MONEY },
      { t: "n", v: calc.funded.afterInterest[year * 12 - 1], z: MONEY },
      { t: "n", v: months[11].onLease, z: WHOLE },
    ]);
  }
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 6 }, { wch: 20 }, { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 40 }, { wch: 20 }];
  return ws;
}

function fundingSheet(XLSX, plan, calc) {
  const rows = [["Ways to fund the dip, compared"], ["", "Own cash only", "Bank loan or overdraft", "Asset finance"]];
  const r = calc.routes;
  const line = function (label, pick, z) {
    rows.push([label].concat(["own", "loan", "asset"].map(function (route) {
      const v = pick(r[route]);
      return v === null ? "Not within 5 years" : { t: "n", v: v, z: z };
    })));
  };
  line("Own cash needed at the worst point", (x) => x.ownCashNeeded, MONEY);
  line("Borrowing at its peak", (x) => x.peakBorrowing, MONEY);
  line("Interest over 5 years", (x) => x.interest, MONEY);
  line("Deepest dip, after interest", (x) => x.dip, MONEY);
  line("Month it's level with today again", (x) => x.levelMonth, "0");
  line("Cash after 5 years compared with today, after interest", (x) => x.gain, MONEY);
  rows.push([]);
  rows.push(["Chosen route", routeNames[plan.funding.route]]);
  rows.push(["Ask a lender for (peak borrowing plus headroom)", { t: "n", v: calc.ask.withHeadroom, z: MONEY }]);
  rows.push([]);
  rows.push(["Returns on the extra cash leasing brings (before borrowing costs)"]);
  const ret = calc.returns;
  rows.push(["IRR over 5 years", ret.irr === null ? "None" : { t: "n", v: ret.irr, z: PCT }]);
  rows.push(["IRR counting items still out on lease", ret.irrWithItems === null ? "None" : { t: "n", v: ret.irrWithItems, z: PCT }]);
  rows.push(["NPV at " + percent(plan.discountRate) + " a year", { t: "n", v: ret.npv, z: MONEY }]);
  rows.push(["NPV counting items still out on lease", { t: "n", v: ret.npvWithItems, z: MONEY }]);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 54 }, { wch: 18 }, { wch: 24 }, { wch: 18 }];
  return ws;
}

function casesSheet(XLSX, plan, calc) {
  const rows = [["Best, base and worst cases (after interest)"], ["", "Best", "Base", "Worst"]];
  const c = calc.cases;
  const line = function (label, pick, z) {
    rows.push([label].concat(["best", "base", "worst"].map(function (k) {
      const v = pick(c[k]);
      return v === null ? "Not within 5 years" : { t: "n", v: v, z: z };
    })));
  };
  line("Lease price change", (x) => x.stress.leasePrice, "0%");
  line("Customers who stop paying, a year", (x) => x.stress.stopPaying, PCT);
  line("Leases ended early, a year", (x) => x.stress.endEarly, PCT);
  line("Refurbishing cost change", (x) => x.stress.refurb, "0%");
  line("Returned item value change", (x) => x.stress.returnedValue, "0%");
  line("Cash after 5 years compared with today", (x) => x.funded.gain, MONEY);
  line("Deepest dip", (x) => x.funded.dip, MONEY);
  line("Month level with today again", (x) => x.funded.levelMonth, "0");
  line("Value left in items at the end of year 5", (x) => x.plan.valueLeft, MONEY);
  rows.push([]);
  rows.push(["Worst case: " + caseWords(plan, "worst")]);
  rows.push(["Best case: " + caseWords(plan, "best")]);
  rows.push([]);
  rows.push(["How far one thing can go before the plan stops paying back within 5 years, after interest"]);
  const l = calc.limits;
  const limit = function (label, value, z, now) {
    rows.push([label, value === null ? "Never, within the range tested" : value.already ? "Already doesn't pay back" : { t: "n", v: value.value, z: z }, "Now", { t: "n", v: now, z: z }]);
  };
  limit("Lowest lease price", l.leasePrice, MONEY_P, plan.figures.lease);
  limit("Most customers who stop paying, a year", l.stopPaying, PCT, plan.figures.stopPaying || 0);
  limit("Most leases ended early, a year", l.endEarly, PCT, plan.figures.endEarly || 0);
  limit("Highest refurbishing cost", l.refurb, MONEY, plan.figures.refurb);
  rows.push([]);
  rows.push(["One worst-case setting at a time: cash after 5 years, after interest"]);
  calc.sensitivity.forEach(function (s) {
    rows.push([s.label, { t: "n", v: s.result, z: MONEY }, "Change", { t: "n", v: s.change, z: MONEY }]);
  });
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 60 }, { wch: 20 }, { wch: 18 }, { wch: 18 }];
  return ws;
}
