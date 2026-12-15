// Draws the cash chart: how much more or less cash the business has than "today",
// month by month for 5 years. Above the dashed line is ahead; below is behind.
// It can draw several lines (for example after interest and before, or best, base
// and worst), and shows each line's value for the month under the pointer.

import { roundedPounds, signedPounds, when } from "./format.js";
import { MONTHS } from "./model.js";

const WIDTH = 600;
const LEFT = 58;
const RIGHT = 14;
const TOP = 18;
const BOTTOM = 34;

// svg:   the <svg> element to draw into
// lines: [{ values: [60 numbers], label, colour, width, dash, main }]
//        The line marked main gets the shading, the dip marker and the end label.
// height: 250 for a big chart, smaller for a mini one
export function drawCashChart(svg, lines, height = 250) {
  const main = lines.find(function (line) {
    return line.main;
  }) || lines[0];

  // The chart always shows at least £10,000 above and below the line.
  let highest = 10000;
  let lowest = -10000;
  lines.forEach(function (line) {
    line.values.forEach(function (value) {
      if (value > highest) highest = value;
      if (value < lowest) lowest = value;
    });
  });
  const range = highest - lowest;
  highest += range * 0.08;
  lowest -= range * 0.16;

  const x = (month) => LEFT + (month / MONTHS) * (WIDTH - LEFT - RIGHT);
  const y = (amount) => TOP + ((highest - amount) / (highest - lowest)) * (height - TOP - BOTTOM);
  const zero = y(0);
  const font = 'font-family="var(--body)"';
  const mono = 'font-family="var(--mono)"';
  const pointsOf = function (values) {
    return [[0, 0]].concat(values.map((value, i) => [i + 1, value])).map((p) => x(p[0]).toFixed(1) + "," + y(p[1]).toFixed(1)).join(" ");
  };

  let html = "";
  html += '<defs><clipPath id="' + svg.id + 'Above"><rect x="0" y="0" width="' + WIDTH + '" height="' + zero + '"/></clipPath>';
  html += '<clipPath id="' + svg.id + 'Below"><rect x="0" y="' + zero + '" width="' + WIDTH + '" height="' + Math.max(0, height - zero) + '"/></clipPath></defs>';

  for (let year = 1; year <= 5; year++) {
    const yearEnd = x(year * 12);
    html += '<line x1="' + yearEnd + '" y1="' + TOP + '" x2="' + yearEnd + '" y2="' + (height - BOTTOM) + '" stroke="var(--line)" stroke-width="1"/>';
    html += '<text x="' + x(year * 12 - 6) + '" y="' + (height - 12) + '" text-anchor="middle" font-size="12" fill="var(--muted)" ' + font + ">Year " + year + "</text>";
  }

  const mainLine = pointsOf(main.values);
  const area = "M" + x(0) + "," + y(0) + " L" + mainLine.split(" ").join(" L") + " L" + x(MONTHS) + "," + y(0) + " Z";
  html += '<path d="' + area + '" fill="var(--teal)" opacity="0.16" clip-path="url(#' + svg.id + 'Above)"/>';
  html += '<path d="' + area + '" fill="var(--ochre)" opacity="0.2" clip-path="url(#' + svg.id + 'Below)"/>';
  html += '<line x1="' + LEFT + '" y1="' + zero + '" x2="' + (WIDTH - RIGHT) + '" y2="' + zero + '" stroke="var(--slate)" stroke-width="1.5" stroke-dasharray="4 4"/>';
  html += '<text x="' + (LEFT - 6) + '" y="' + (zero + 4) + '" text-anchor="end" font-size="12" fill="var(--muted)" ' + mono + ">£0</text>";
  html += '<text x="' + (LEFT + 4) + '" y="' + (zero - 7) + '" font-size="11.5" fill="var(--muted)" ' + font + ">same as today</text>";

  // Other lines first, then the main line on top.
  lines.forEach(function (line) {
    if (line === main) return;
    html += '<polyline points="' + pointsOf(line.values) + '" fill="none" stroke="' + line.colour + '" stroke-width="' + (line.width || 1.75) + '"' +
      (line.dash ? ' stroke-dasharray="' + line.dash + '"' : "") + ' stroke-linejoin="round"/>';
  });
  html += '<polyline points="' + mainLine + '" fill="none" stroke="' + (main.colour || "var(--teal)") + '" stroke-width="' + (main.width || 2.5) + '" stroke-linejoin="round"/>';

  // Mark the deepest point of the main line.
  let dip = 0;
  let dipMonth = 0;
  main.values.forEach(function (value, i) {
    if (value < dip) {
      dip = value;
      dipMonth = i + 1;
    }
  });
  if (dip < 0) {
    const dipX = x(dipMonth);
    const dipY = y(dip);
    const labelX = Math.min(Math.max(dipX, LEFT + 34), WIDTH - RIGHT - 34);
    html += '<circle cx="' + dipX + '" cy="' + dipY + '" r="4.5" fill="var(--ochre)"/>';
    html += '<text x="' + labelX + '" y="' + (dipY + 19) + '" text-anchor="middle" font-size="12" fill="var(--ochre)" ' + mono + ">" + roundedPounds(dip) + "</text>";
  }

  // Mark where the main line ends after 5 years.
  const end = main.values[MONTHS - 1];
  const endY = y(end);
  const endColour = end >= 0 ? "var(--teal)" : "var(--ochre)";
  html += '<circle cx="' + x(MONTHS) + '" cy="' + endY + '" r="4.5" fill="' + endColour + '"/>';
  html += '<text x="' + (x(MONTHS) - 8) + '" y="' + (end >= 0 ? endY - 9 : endY + 18) + '" text-anchor="end" font-size="12" fill="' + endColour + '" ' + mono + ">" + signedPounds(end) + "</text>";

  // The pointer readout, filled in on hover or tap.
  html += '<g class="readout" visibility="hidden"><line class="guide" y1="' + TOP + '" y2="' + (height - BOTTOM) + '" stroke="var(--ink)" stroke-width="1" opacity="0.35"/>' +
    '<g class="dots"></g><rect class="box" rx="6" fill="var(--surface)" stroke="var(--line)"/><text class="txt" font-size="12" fill="var(--ink)" ' + font + "></text></g>";
  html += '<rect class="hit" x="' + LEFT + '" y="0" width="' + (WIDTH - LEFT - RIGHT) + '" height="' + height + '" fill="transparent"/>';

  svg.setAttribute("viewBox", "0 0 " + WIDTH + " " + height);
  svg.innerHTML = html;
  svg.chartData = { lines, x, y, height };
  if (!svg.chartListening) {
    svg.chartListening = true;
    svg.addEventListener("pointermove", showReadout);
    svg.addEventListener("pointerdown", showReadout);
    svg.addEventListener("pointerleave", function () {
      const readout = svg.querySelector(".readout");
      if (readout) readout.setAttribute("visibility", "hidden");
    });
  }
}

function showReadout(event) {
  const svg = event.currentTarget;
  const data = svg.chartData;
  if (!data) return;
  const box = svg.getBoundingClientRect();
  const scale = WIDTH / box.width;
  const px = (event.clientX - box.left) * scale;
  const month = Math.min(MONTHS, Math.max(1, Math.round(((px - LEFT) / (WIDTH - LEFT - RIGHT)) * MONTHS)));
  const readout = svg.querySelector(".readout");
  const guideX = data.x(month);
  readout.querySelector(".guide").setAttribute("x1", guideX);
  readout.querySelector(".guide").setAttribute("x2", guideX);

  let dots = "";
  const textLines = [when(month).replace("year", "Year")];
  data.lines.forEach(function (line) {
    const value = line.values[month - 1];
    dots += '<circle cx="' + guideX + '" cy="' + data.y(value) + '" r="3.5" fill="' + (line.colour || "var(--teal)") + '"/>';
    textLines.push((line.label ? line.label + ": " : "") + signedPounds(value));
  });
  readout.querySelector(".dots").innerHTML = dots;

  const text = readout.querySelector(".txt");
  text.innerHTML = "";
  textLines.forEach(function (line, i) {
    const tspan = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
    tspan.setAttribute("x", "0");
    tspan.setAttribute("dy", i === 0 ? "0" : "15");
    if (i === 0) tspan.setAttribute("font-weight", "600");
    tspan.textContent = line;
    text.appendChild(tspan);
  });
  const widest = Math.max.apply(null, textLines.map((line) => line.length)) * 6.4 + 16;
  const boxHeight = textLines.length * 15 + 10;
  const onRight = guideX + 12 + widest < WIDTH - RIGHT;
  const boxX = onRight ? guideX + 10 : guideX - 10 - widest;
  const boxY = TOP + 4;
  const rect = readout.querySelector(".box");
  rect.setAttribute("x", boxX);
  rect.setAttribute("y", boxY);
  rect.setAttribute("width", widest);
  rect.setAttribute("height", boxHeight);
  text.setAttribute("transform", "translate(" + (boxX + 8) + "," + (boxY + 17) + ")");
  text.querySelectorAll("tspan").forEach(function (tspan) {
    tspan.setAttribute("x", "0");
  });
  readout.setAttribute("visibility", "visible");
}
