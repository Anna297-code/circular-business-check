// The maths behind the Circular Business Check.
//
// It works out a business's cash month by month for 5 years, twice:
//   1. "today": it carries on selling everything, as it does now
//   2. "with leasing": it leases a share of what it makes instead of selling it
// The gap between the two is what the cash chart shows.
//
// Leases are tracked in monthly batches ("cohorts"), so the model can follow
// customers who stop paying or end a lease early, and items that come back
// early and get leased again. With no customers stopping or ending early it
// gives exactly the same answers as the walkthrough page.
//
// On top of that sit:
//   - funding: own cash, a bank loan or asset finance, and the interest each costs
//   - returns: payback, IRR and NPV
//   - stress tests: best, base and worst cases, and break-even points
//
// Basis: all figures exclude VAT, are before corporation tax, and keep today's
// prices (no inflation) unless a price jump is tested.

export const MONTHS = 60; // 5 years
export const PRICE_JUMP_MONTH = 13; // a price jump starts at the beginning of year 2

// A yearly rate (0.03 = 3% a year) as the matching monthly rate.
function monthly(yearly) {
  return 1 - Math.pow(1 - Math.min(Math.max(yearly, 0), 0.99), 1 / 12);
}

// figures: one business's numbers (see sectors.js for what each one means)
// share:   how much is leased instead of sold, from 0 to 1 (0.2 means 1 in 5)
// jump:    how much material prices rise from year 2, from 0 to 1 (0.3 means +30%)
export function runPlan(figures, share, jump = 0) {
  const f = figures;
  const perMonth = f.perYear / 12;
  const sold = perMonth * (1 - share);
  const leased = perMonth * share;
  const L = f.leaseMonths;
  const pStop = monthly(f.stopPaying || 0);
  const pEarly = monthly(f.endEarly || 0);
  const fee = f.earlyFee || 0; // months of lease payments charged when a lease ends early
  const recovered = f.recovered === undefined ? 1 : f.recovered;

  let cohorts = []; // { start, active }
  let stock = 0; // returned items waiting to be leased again
  let cashToday = 0;
  let cashWithLeasing = 0;
  let dip = 0;
  let dipMonth = 0;
  let refurbishedTotal = 0;
  let lostTotal = 0;
  let stoppedTotal = 0;
  let endedEarlyTotal = 0;
  const gapByMonth = [];
  const rows = [];

  for (let month = 1; month <= MONTHS; month++) {
    const priceJump = month >= PRICE_JUMP_MONTH ? jump : 0;
    const costToMake = f.make + f.makeMaterials * priceJump;
    const costToRefurb = f.refurb + f.refurbMaterials * priceJump;

    // 1. Leases that have run their full term come back.
    let returnedAtEnd = 0;
    cohorts = cohorts.filter(function (c) {
      if (month - c.start >= L) {
        returnedAtEnd += c.active;
        return false;
      }
      return true;
    });

    // 2. Some customers stop paying, and some end their lease early.
    let stopped = 0;
    let endedEarly = 0;
    for (const c of cohorts) {
      const s = c.active * pStop;
      const e = c.active * pEarly;
      c.active -= s + e;
      stopped += s;
      endedEarly += e;
    }
    const recoveredItems = stopped * recovered;
    lostTotal += stopped - recoveredItems;
    stoppedTotal += stopped;
    endedEarlyTotal += endedEarly;
    stock += returnedAtEnd + endedEarly + recoveredItems;

    // 3. New leases: use returned items first (refurbished), then make new ones.
    const refurbished = Math.min(stock, leased);
    stock -= refurbished;
    const madeForLeasing = leased - refurbished;
    refurbishedTotal += refurbished;
    cohorts.push({ start: month, active: leased });

    let onLease = 0;
    for (const c of cohorts) onLease += c.active;

    // 4. Cash this month.
    const salesIncome = sold * f.price;
    const leaseIncome = onLease * f.lease;
    const feeIncome = endedEarly * fee * f.lease;
    const makeCost = (sold + madeForLeasing) * costToMake;
    const refurbCost = refurbished * costToRefurb;
    const upkeepCost = onLease * f.upkeep;
    const netWith = salesIncome + leaseIncome + feeIncome - makeCost - refurbCost - upkeepCost;
    const netToday = perMonth * (f.price - costToMake);

    cashToday += netToday;
    cashWithLeasing += netWith;
    const gap = cashWithLeasing - cashToday;
    gapByMonth.push(gap);
    if (gap < dip) {
      dip = gap;
      dipMonth = month;
    }

    rows.push({
      month,
      leasesStarted: leased,
      onLease,
      sold,
      madeForLeasing,
      refurbished,
      stopped,
      endedEarly,
      salesIncome,
      leaseIncome,
      feeIncome,
      makeCost,
      refurbCost,
      upkeepCost,
      netWith,
      netToday,
      difference: netWith - netToday,
      gap,
    });
  }

  const levelMonth = firstLevelMonth(gapByMonth, dipMonth);

  // Lease payments still due at the end of year 5 on leases that are running.
  let signedIncome = 0;
  let onLeaseAtEnd = 0;
  for (const c of cohorts) {
    const paid = MONTHS - c.start + 1;
    signedIncome += c.active * f.lease * (L - paid);
    onLeaseAtEnd += c.active;
  }

  return {
    cashToday,
    cashWithLeasing,
    gain: cashWithLeasing - cashToday,
    dip,
    dipMonth,
    levelMonth,
    gapByMonth,
    rows,
    refurbished: refurbishedTotal,
    makingSaved: refurbishedTotal * (f.make - f.refurb),
    signedIncome,
    onLeaseAtEnd,
    inStockAtEnd: stock,
    valueLeft: (onLeaseAtEnd + stock) * f.returnedValue,
    stopped: stoppedTotal,
    endedEarly: endedEarlyTotal,
    lost: lostTotal,
    jump,
  };
}

// The first month after the dip when the line is back at £0 or above. null if never.
function firstLevelMonth(line, dipMonth) {
  for (let i = dipMonth; i < line.length; i++) {
    if (line[i] >= 0) return i + 1;
  }
  return null;
}

// How much a price jump costs over 5 years, with and without leasing.
export function priceJumpCost(figures, share, jump) {
  const normal = runPlan(figures, share, 0);
  const withJump = runPlan(figures, share, jump);
  const extraToday = normal.cashToday - withJump.cashToday;
  const extraWithLeasing = normal.cashWithLeasing - withJump.cashWithLeasing;
  return { extraToday, extraWithLeasing, saved: extraToday - extraWithLeasing };
}

// One item leased instead of sold, the way the pitch's "one desk" example explains it.
export function oneItem(figures) {
  const perMonth = figures.lease - figures.upkeep;
  return {
    behindOnDayOne: figures.price, // selling brings in the price now; leasing doesn't
    perMonth,
    monthsToCatchUp: Math.ceil(figures.price / perMonth),
    overLease: perMonth * figures.leaseMonths - figures.make,
    sellingProfit: figures.price - figures.make,
  };
}

// ---------------------------------------------------------------------------
// Funding: how the dip is paid for, and what that costs
// ---------------------------------------------------------------------------
// funding: {
//   route:   "own" (own cash only), "loan" (a bank loan or overdraft drawn as needed)
//            or "asset" (asset finance: a lender pays part of the cost of each
//            new item, repaid monthly over the lease)
//   ownCash: own cash the business can put in, in £ (null = not said)
//   rate:    interest a year, e.g. 0.08
//   advance: for asset finance, the share of each item's cost the lender pays, e.g. 0.8
// }
export const FUNDING_ROUTES = ["own", "loan", "asset"];

export function applyFunding(plan, figures, funding) {
  const route = funding.route;
  const own = funding.ownCash === null || funding.ownCash === undefined ? 0 : funding.ownCash;
  const r = funding.rate / 12;
  const gaps = plan.gapByMonth;
  const rows = plan.rows;
  const afterInterest = []; // the gap after interest paid so far
  const borrowedByMonth = [];
  const interestByMonth = [];
  let interest = 0;
  let peakBorrowing = 0;
  let ownCashNeeded = 0;

  if (route === "loan") {
    // Own cash covers the gap first; a loan covers the rest. Interest is paid monthly
    // on what was borrowed at the start of the month, and the loan is repaid as soon
    // as cash comes back.
    let position = 0; // gap after interest so far
    let balance = 0;
    for (let i = 0; i < MONTHS; i++) {
      const thisMonthInterest = balance * r;
      interest += thisMonthInterest;
      position += rows[i].difference - thisMonthInterest;
      balance = Math.max(0, -position - own);
      peakBorrowing = Math.max(peakBorrowing, balance);
      ownCashNeeded = Math.max(ownCashNeeded, Math.min(own, -position));
      afterInterest.push(position);
      borrowedByMonth.push(balance);
      interestByMonth.push(thisMonthInterest);
    }
  } else if (route === "asset") {
    // Each new item made for leasing: the lender pays `advance` of its cost now,
    // repaid in equal monthly payments over the lease length, starting next month.
    const n = figures.leaseMonths;
    const payment = r > 0 ? r / (1 - Math.pow(1 + r, -n)) : 1 / n; // per £1 borrowed
    const loans = []; // { amount, start, balance }
    let cumulativeInterest = 0;
    let bankDifference = 0; // actual bank balance compared with today, including loans
    for (let i = 0; i < MONTHS; i++) {
      const month = i + 1;
      let cashFromLender = 0;
      let monthInterest = 0;
      for (const loan of loans) {
        if (loan.balance <= 0.0001) continue;
        const due = loan.amount * payment;
        const interestPart = loan.balance * r;
        const principalPart = Math.min(due - interestPart, loan.balance);
        loan.balance -= principalPart;
        cashFromLender -= interestPart + principalPart;
        monthInterest += interestPart;
      }
      const costOfNew = rows[i].madeForLeasing * (figures.make + figures.makeMaterials * (month >= PRICE_JUMP_MONTH ? plan.jump : 0));
      const advance = costOfNew * funding.advance;
      if (advance > 0) loans.push({ amount: advance, start: month, balance: advance });
      cashFromLender += advance;
      cumulativeInterest += monthInterest;
      interest += monthInterest;
      bankDifference += rows[i].difference + cashFromLender;
      let outstanding = 0;
      for (const loan of loans) outstanding += loan.balance;
      peakBorrowing = Math.max(peakBorrowing, outstanding);
      ownCashNeeded = Math.max(ownCashNeeded, -bankDifference);
      afterInterest.push(gaps[i] - cumulativeInterest);
      borrowedByMonth.push(outstanding);
      interestByMonth.push(monthInterest);
    }
  } else {
    // Own cash only: no interest.
    for (let i = 0; i < MONTHS; i++) {
      afterInterest.push(gaps[i]);
      borrowedByMonth.push(0);
      interestByMonth.push(0);
      ownCashNeeded = Math.max(ownCashNeeded, -gaps[i]);
    }
  }

  let dip = 0;
  let dipMonth = 0;
  afterInterest.forEach(function (value, i) {
    if (value < dip) {
      dip = value;
      dipMonth = i + 1;
    }
  });

  return {
    route,
    interest,
    peakBorrowing,
    ownCashNeeded,
    // Own cash the business said it has, against what this route needs from it
    ownCashShort: funding.ownCash === null || funding.ownCash === undefined ? null : Math.max(0, ownCashNeeded - funding.ownCash),
    afterInterest,
    borrowedByMonth,
    interestByMonth,
    dip,
    dipMonth,
    levelMonth: firstLevelMonth(afterInterest, dipMonth),
    gain: afterInterest[MONTHS - 1],
  };
}

// ---------------------------------------------------------------------------
// Returns: IRR and NPV on the extra cash leasing brings, month by month
// ---------------------------------------------------------------------------
// flows: monthly cash differences (negative early on, positive later)
// Gives the yearly rate, or null if there isn't one (for example, it never pays back).
export function irr(flows) {
  const npvAt = function (monthlyRate) {
    let total = 0;
    for (let i = 0; i < flows.length; i++) total += flows[i] / Math.pow(1 + monthlyRate, i + 1);
    return total;
  };
  let low = -0.99 / 12;
  let high = 1; // 100% a month: far above any real answer
  if (npvAt(low) * npvAt(high) > 0) return null;
  for (let step = 0; step < 200; step++) {
    const mid = (low + high) / 2;
    if (npvAt(low) * npvAt(mid) <= 0) high = mid;
    else low = mid;
  }
  const monthlyRate = (low + high) / 2;
  return Math.pow(1 + monthlyRate, 12) - 1;
}

// Net present value at a yearly discount rate (0.1 = 10%).
export function npv(flows, yearlyRate) {
  const m = Math.pow(1 + yearlyRate, 1 / 12) - 1;
  let total = 0;
  for (let i = 0; i < flows.length; i++) total += flows[i] / Math.pow(1 + m, i + 1);
  return total;
}

// The returns an investor looks at, on the extra cash leasing brings.
// endValue: optional value at the end of year 5 (items still out on lease), added in month 60.
export function returns(plan, discountRate) {
  const flows = plan.rows.map(function (row) {
    return row.difference;
  });
  const withEnd = flows.slice();
  withEnd[MONTHS - 1] += plan.valueLeft;
  return {
    irr: irr(flows),
    irrWithItems: irr(withEnd),
    npv: npv(flows, discountRate),
    npvWithItems: npv(withEnd, discountRate),
    moneyMultiple: plan.dip < 0 ? (plan.gain - plan.dip) / -plan.dip : null, // cash back for each £1 at the worst point
  };
}

// ---------------------------------------------------------------------------
// Stress tests: best, base and worst cases
// ---------------------------------------------------------------------------
// stress: {
//   leasePrice:    change to the lease price, e.g. -0.1 for 10% lower
//   stopPaying:    customers who stop paying, a year (absolute, e.g. 0.03)
//   endEarly:      leases ended early, a year (absolute, e.g. 0.1)
//   refurb:        change to the cost of refurbishing, e.g. 0.25 for 25% more
//   returnedValue: change to what a returned item is worth, e.g. -0.5 for half
// }
export function stressed(figures, stress) {
  return {
    ...figures,
    lease: figures.lease * (1 + stress.leasePrice),
    stopPaying: stress.stopPaying,
    endEarly: stress.endEarly,
    refurb: figures.refurb * (1 + stress.refurb),
    refurbMaterials: figures.refurbMaterials * (1 + stress.refurb),
    returnedValue: figures.returnedValue * (1 + stress.returnedValue),
  };
}

// The three standard cases, built from the business's own figures.
export function presetStress(figures, which) {
  const own = { leasePrice: 0, stopPaying: figures.stopPaying || 0, endEarly: figures.endEarly || 0, refurb: 0, returnedValue: 0 };
  if (which === "worst") {
    return {
      leasePrice: -0.05,
      stopPaying: own.stopPaying + 0.02,
      endEarly: own.endEarly + 0.05,
      refurb: 0.2,
      returnedValue: -0.5,
    };
  }
  if (which === "best") {
    return { leasePrice: 0.05, stopPaying: own.stopPaying, endEarly: own.endEarly, refurb: -0.1, returnedValue: 0.2 };
  }
  return own;
}

// Everything for one case: the plan, after funding, and returns.
export function evaluate(figures, share, jump, funding, discountRate) {
  const plan = runPlan(figures, share, jump);
  const funded = applyFunding(plan, figures, funding);
  return { plan, funded, returns: returns(plan, discountRate) };
}

// ---------------------------------------------------------------------------
// Break-even points: how bad can one thing get before the plan stops paying
// within 5 years (the 5-year result after interest falls to £0)?
// ---------------------------------------------------------------------------
// Gives the value where it tips over, or null if it never does within the range.
function solve(resultAt, from, to) {
  const a = resultAt(from);
  const b = resultAt(to);
  if (a < 0) return { value: from, already: true };
  if (b >= 0) return null;
  let low = from;
  let high = to;
  for (let step = 0; step < 60; step++) {
    const mid = (low + high) / 2;
    if (resultAt(mid) >= 0) low = mid;
    else high = mid;
  }
  return { value: low, already: false };
}

export function breakEvens(figures, share, funding) {
  const resultWith = function (changed) {
    const plan = runPlan(changed, share, 0);
    return applyFunding(plan, changed, funding).gain;
  };
  return {
    leasePrice: solve(function (price) {
      return resultWith({ ...figures, lease: price });
    }, figures.lease, figures.upkeep + 0.01),
    stopPaying: solve(function (rate) {
      return resultWith({ ...figures, stopPaying: rate });
    }, figures.stopPaying || 0, 0.6),
    endEarly: solve(function (rate) {
      return resultWith({ ...figures, endEarly: rate });
    }, figures.endEarly || 0, 0.6),
    refurb: solve(function (cost) {
      return resultWith({ ...figures, refurb: cost, refurbMaterials: Math.min(figures.refurbMaterials, cost) });
    }, figures.refurb, figures.make * 3),
  };
}

// One thing at a time: how much each worst-case setting moves the 5-year result.
export function sensitivity(figures, share, funding, worst) {
  const base = applyFunding(runPlan(figures, share, 0), figures, funding).gain;
  const own = presetStress(figures, "base");
  const tests = [
    { key: "leasePrice", label: "Lease price " + Math.round(-worst.leasePrice * 100) + "% lower" },
    { key: "stopPaying", label: Math.round(worst.stopPaying * 1000) / 10 + "% of customers stop paying each year" },
    { key: "endEarly", label: Math.round(worst.endEarly * 1000) / 10 + "% of leases end early each year" },
    { key: "refurb", label: "Refurbishing costs " + Math.round(worst.refurb * 100) + "% more" },
  ];
  return tests.map(function (test) {
    const one = { ...own };
    one[test.key] = worst[test.key];
    const changed = stressed(figures, one);
    const result = applyFunding(runPlan(changed, share, 0), changed, funding).gain;
    return { key: test.key, label: test.label, result, change: result - base };
  });
}
