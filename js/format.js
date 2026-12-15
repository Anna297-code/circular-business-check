// Turns numbers into words and pounds for the screens.

const MINUS = "−"; // a proper minus sign, which reads better than a hyphen

// Big totals, rounded to the nearest £100: -64187.5 becomes "−£64,200".
// Pass 10 as the second number to round to the nearest £10 instead: 131250 stays "£131,250".
export function roundedPounds(amount, nearest = 100) {
  const rounded = Math.round(Math.abs(amount) / nearest) * nearest;
  const sign = amount < 0 && rounded > 0 ? MINUS : "";
  return sign + "£" + rounded.toLocaleString("en-GB");
}

// Same as roundedPounds, but with a + in front of gains: "+£32,900".
export function signedPounds(amount) {
  const text = roundedPounds(amount);
  return amount > 0 && text !== "£0" ? "+" + text : text;
}

// Exact amounts, with pence only when needed: 600 becomes "£600", 22.5 becomes "£22.50".
export function pounds(amount) {
  const whole = Number.isInteger(Math.round(amount * 100) / 100);
  const text = Math.abs(amount).toLocaleString("en-GB", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return (amount < 0 ? MINUS : "") + "£" + text;
}

// "a" or "an" in front of a word: "an office furniture business", "a workwear business".
export function aOrAn(word) {
  return ("aeiou".includes(word.charAt(0).toLowerCase()) ? "an " : "a ") + word;
}

// A count of items, rounded: 99.99999 becomes "100".
export function count(amount) {
  return Math.round(amount).toLocaleString("en-GB");
}

// Month 26 is year 3, month 2.
export function yearAndMonth(month) {
  const year = Math.ceil(month / 12);
  return { year: year, month: month - (year - 1) * 12 };
}

// "1 in 5" for 0.2, "1 in 10" for 0.1, otherwise "35%".
export function shareInWords(share) {
  const oneIn = 1 / share;
  if (Math.abs(oneIn - Math.round(oneIn)) < 0.001) return "1 in " + Math.round(oneIn);
  return Math.round(share * 100) + "%";
}

// 0.141 becomes "14%"; pass 1 for one decimal place: "2.5%".
export function percent(fraction, digits = 0) {
  const value = Math.round(fraction * 100 * Math.pow(10, digits)) / Math.pow(10, digits);
  return (value < 0 ? MINUS : "") + Math.abs(value).toLocaleString("en-GB", { maximumFractionDigits: digits }) + "%";
}

// Month 56 becomes "year 5, month 8".
export function when(month) {
  const ym = yearAndMonth(month);
  return "year " + ym.year + ", month " + ym.month;
}

// Rounds up to the next step: 87,010 becomes 90,000 with a step of 5,000.
export function roundUp(amount, step) {
  return Math.ceil(amount / step) * step;
}

// Text for the PDF, whose built-in font can't draw a few characters.
export function plainText(text) {
  return String(text)
    .replaceAll(MINUS, "-")
    .replaceAll("≈", "about ")
    .replaceAll("→", "to")
    .replaceAll(" ", " ");
}
