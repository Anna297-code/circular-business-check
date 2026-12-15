// Picking up answers from the 2-minute quiz, so a business doesn't answer the
// same questions twice.
//
// In a real version, the quiz's last screen would have a "See if it pays" button
// that opens the Circular Business Check with the quiz's answers on the end of the address:
//
//   index.html?from=quiz&sector=furniture&size=10-49&interested=leasing,repair
//
// The real quiz has its own lists of sectors and practices, which would need
// matching to the prototype's. This prototype uses its own names instead.

import { sectors } from "./sectors.js";

// Business sizes, in the bands UK statistics use.
// "250-plus", not "250+", because a + in an address is read as a space.
export const SIZES = [
  { id: "1-9", words: "1–9 people" },
  { id: "10-49", words: "10–49 people" },
  { id: "50-249", words: "50–249 people" },
  { id: "250-plus", words: "250 or more people" },
];

// The circular practices the quiz asks about. Only leasing works in this prototype.
export const PRACTICES = [
  { id: "leasing", words: "leasing", works: true },
  { id: "repair", words: "repair" },
  { id: "resale", words: "reuse and resale" },
  { id: "refurbish", words: "refurbishing" },
  { id: "service", words: "product as a service" },
  { id: "takeback", words: "taking back old products" },
];

// What "See an example" pretends the quiz sent: the furniture maker from the pitch.
export const EXAMPLE_QUIZ = "?from=quiz&sector=furniture&size=10-49&interested=leasing,repair";

// Reads the quiz's answers from the ?... part of an address.
// Gives null if the person didn't come from the quiz. Answers the prototype
// doesn't recognise are left out, so a bad address can't break anything.
export function readQuizAnswers(search) {
  const params = new URLSearchParams(search);
  if (params.get("from") !== "quiz") return null;
  const sector = sectors.find((s) => s.id === params.get("sector")) || null;
  const size = SIZES.find((s) => s.id === params.get("size")) || null;
  const interested = (params.get("interested") || "")
    .split(",")
    .map((id) => PRACTICES.find((p) => p.id === id.trim()))
    .filter(Boolean);
  return { sector, size, interested };
}

// Joins ["a", "b", "c"] into "a, b and c".
function andList(items) {
  if (items.length <= 1) return items.join("");
  return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}

// The words shown on step 1, as a list of short sentences, e.g.
// "You make office furniture, and 10–49 people work there."
export function quizWords(answers) {
  const sentences = [];
  const sector = answers.sector ? "You make " + answers.sector.name.toLowerCase() : "";
  const size = answers.size ? answers.size.words + " work there" : "";
  if (sector && size) sentences.push(sector + ", and " + size + ".");
  else if (sector) sentences.push(sector + ".");
  else if (size) sentences.push(size + ".");
  if (answers.interested.length > 0) sentences.push("You're interested in " + andList(answers.interested.map((p) => p.words)) + ".");
  if (!answers.sector) sentences.push("Your sector isn't in this prototype yet, so pick the nearest match below.");
  return sentences;
}
