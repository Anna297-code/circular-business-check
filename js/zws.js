// The ZWS overview: what Zero Waste Scotland would see, combined across every business.
// Only combined counts are kept, so no single business can be identified.
// All the starting figures are MADE UP for the prototype. They're the same as screen 10 of the walkthrough page.

export const reasons = [
  { id: "cash", label: "Couldn't cover the cash dip", short: "Cash dip",
    action: "work with lenders on funding that matches the dip, like equipment finance." },
  { id: "funding", label: "Couldn't find funding", short: "Couldn't find funding",
    action: "point businesses to funders that suit slow-earning models." },
  { id: "customers", label: "Customers weren't keen", short: "Customers not keen",
    action: "share case studies of customers who lease or rent." },
  { id: "supplier", label: "Supplier problems", short: "Supplier problems",
    action: "help businesses find circular suppliers." },
  { id: "complicated", label: "Too complicated", short: "Too complicated",
    action: "make the Circular Business Check simpler, or offer adviser help alongside it." },
  { id: "other", label: "Something else", short: "Something else",
    action: "read the reasons businesses typed in, to find the pattern." },
];

// Made-up counts for this quarter, before your plan is added.
const startingFigures = {
  started: 412,
  wentAhead: 60,
  stopped: { cash: 82, funding: 46, customers: 34, supplier: 22, complicated: 10, other: 6 },
  changes: [
    { label: "Rent or lease", count: 140, lease: true },
    { label: "Repair", count: 91 },
    { label: "Refurbish", count: 74 },
    { label: "Reuse or resell", count: 58 },
    { label: "Product as a service", count: 33 },
    { label: "Take back", count: 16 },
  ],
};

function percent(part, whole) {
  return Math.round((part / whole) * 100);
}

// decision: null (not decided yet), { goingAhead: true },
//           or { goingAhead: false, reason: "cash" } (one of the reason ids above)
export function overview(decision) {
  const decided = decision !== null;
  const started = startingFigures.started + (decided ? 1 : 0);
  const wentAhead = startingFigures.wentAhead + (decided && decision.goingAhead ? 1 : 0);

  let stoppedTotal = 0;
  const why = reasons.map(function (reason) {
    const yours = decided && !decision.goingAhead && decision.reason === reason.id;
    const count = startingFigures.stopped[reason.id] + (yours ? 1 : 0);
    stoppedTotal += count;
    return { id: reason.id, label: reason.short, action: reason.action, count: count, yours: yours };
  });
  why.forEach(function (row) {
    row.percent = percent(row.count, stoppedTotal);
  });
  why.sort(function (a, b) {
    return b.count - a.count;
  });

  const changes = startingFigures.changes.map(function (change) {
    const yours = decided && change.lease === true; // the prototype only does leasing
    const count = change.count + (yours ? 1 : 0);
    return { label: change.label, count: count, percent: percent(count, started), yours: yours };
  });

  return {
    started: started,
    wentAheadPercent: percent(wentAhead, wentAhead + stoppedTotal),
    why: why,
    top: why[0],
    changes: changes,
  };
}
