// Typical figures for each example sector, and the questions on the "Your numbers" screen.
// Every figure here is MADE UP for the prototype. A real version would start from
// trusted figures (ZWS's records and published research) and say where each came from.

export const sectors = [
  {
    id: "furniture",
    name: "Office furniture",
    item: "desk",
    items: "desks",
    // The same made-up furniture maker as the walkthrough page and the pitch.
    figures: {
      perYear: 500,
      price: 600,
      make: 350,
      makeMaterials: 200,
      lease: 25,
      leaseMonths: 36,
      upkeep: 2.5,
      refurb: 120,
      refurbMaterials: 40,
      returnedValue: 150,
      stopPaying: 0,
      recovered: 0.8,
      endEarly: 0,
      earlyFee: 3,
    },
  },
  {
    id: "workwear",
    name: "Workwear",
    item: "uniform set",
    items: "uniform sets",
    figures: {
      perYear: 3000,
      price: 95,
      make: 55,
      makeMaterials: 30,
      lease: 5,
      leaseMonths: 24,
      upkeep: 1,
      refurb: 15,
      refurbMaterials: 5,
      returnedValue: 15,
      stopPaying: 0,
      recovered: 0.8,
      endEarly: 0,
      earlyFee: 2,
    },
  },
  {
    id: "catering",
    name: "Catering equipment",
    item: "coffee machine",
    items: "coffee machines",
    figures: {
      perYear: 120,
      price: 2400,
      make: 1500,
      makeMaterials: 900,
      lease: 90,
      leaseMonths: 36,
      upkeep: 12,
      refurb: 450,
      refurbMaterials: 150,
      returnedValue: 600,
      stopPaying: 0,
      recovered: 0.8,
      endEarly: 0,
      earlyFee: 3,
    },
  },
];

// The questions on the "Your numbers" screen, in order.
// {item} and {items} are swapped for the sector's words, e.g. "desk" and "desks".
// unit: "count", "pounds", "poundsPerMonth", "months", "percent" (stored as 0.02 for 2%)
//       or "feeMonths" (months of lease payments)
// source: where a real version would get the typical figure from.
export const questions = [
  {
    group: "Selling, as you do today",
    fields: [
      { key: "perYear", label: "{Items} sold a year", unit: "count", min: 1, step: 1,
        source: "Your own figure. Most owners know this one." },
      { key: "price", label: "Price of one {item}", unit: "pounds", min: 1, step: 1,
        source: "Your own figure. Use what customers usually pay." },
      { key: "make", label: "Cost to make one", unit: "pounds", min: 1, step: 1,
        source: "A real version would use the typical cost for businesses in your sector and of your size, from ZWS's figures library." },
      { key: "makeMaterials", label: "…of which materials", unit: "pounds", min: 0, step: 1,
        source: "A real version would use material prices from ZWS's analysts, updated every quarter." },
    ],
  },
  {
    group: "Leasing instead",
    fields: [
      { key: "lease", label: "Lease price", unit: "poundsPerMonth", min: 0.01, step: 0.5,
        source: "A real version would use typical lease prices from published research and other businesses' plans, with names removed." },
      { key: "leaseMonths", label: "Lease length", unit: "months", min: 12, max: 60, step: 1,
        source: "A real version would use the most common contract length in your sector. Between 12 and 60 months works here." },
      { key: "upkeep", label: "Upkeep and admin while on lease", unit: "poundsPerMonth", min: 0, step: 0.5,
        source: "Servicing, cleaning, repairs, and the admin of billing each month. A real version would use published repair studies." },
    ],
  },
  {
    group: "When it comes back",
    fields: [
      { key: "refurb", label: "Cost to refurbish a returned {item}", unit: "pounds", min: 0, step: 1,
        source: "A real version would use published repair studies and ZWS's past advice work." },
      { key: "refurbMaterials", label: "…of which new materials", unit: "pounds", min: 0, step: 1,
        source: "This is why a price jump hurts less: refurbishing needs fewer new materials than making." },
      { key: "returnedValue", label: "What a returned {item} is worth", unit: "pounds", min: 0, step: 1,
        source: "There's little public data on this, so it starts as an estimate. Investors will ask how you know." },
    ],
  },
  {
    group: "If customers stop paying or end early",
    fields: [
      { key: "stopPaying", label: "Customers who stop paying, each year", unit: "percent", min: 0, max: 50, step: 0.5,
        source: "Your own figure, from how customers have paid you before. Your plan starts at 0%, and the What if step tests more. A real version would use typical rates for your sector from lenders." },
      { key: "recovered", label: "…of which you get the {item} back", unit: "percent", min: 0, max: 100, step: 5,
        source: "When a customer stops paying, you usually get most items back to refurbish and lease again. The rest are lost." },
      { key: "endEarly", label: "Leases ended early, each year", unit: "percent", min: 0, max: 50, step: 0.5,
        source: "Customers who hand the {item} back before the lease ends. Your plan starts at 0%, and the What if step tests more." },
      { key: "earlyFee", label: "Fee for ending early", unit: "feeMonths", min: 0, max: 24, step: 1,
        source: "What your contracts charge a customer who ends early, in months of lease payments. Many lease contracts charge a few months." },
    ],
  },
];

// How many figures the business can change (used for "3 of 14 figures are your own").
export const FIGURE_COUNT = questions.reduce(function (total, group) {
  return total + group.fields.length;
}, 0);

// Swaps {item}, {items} and {Items} for the sector's words.
export function wordsFor(text, sector) {
  const capitalItems = sector.items.charAt(0).toUpperCase() + sector.items.slice(1);
  return text
    .replaceAll("{items}", sector.items)
    .replaceAll("{Items}", capitalItems)
    .replaceAll("{item}", sector.item);
}
