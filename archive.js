"use strict";

// Rebuild the offline fixture from a public API response, never from user input.
const fs = require("node:fs");
const {parseGrid} = require("./solver");
const rows = JSON.parse(fs.readFileSync(0, "utf8")).data;
const days = [];
for (let i = 1; i <= 30; i++) {
  const date = "2026-12-" + String(i).padStart(2, "0");
  try {
    const day = parseGrid(rows, date);
    if (!day.actual) throw Error("Missing estimated actuals");
    days.push(day);
  } catch (error) {
    console.error(date, error.message);
  }
}
if (days.length !== 24 || days.at(-1).date !== "2026-12-30") throw Error("Source coverage changed. Review before updating the fixture.");
console.log(`// National Energy System Operator, GB Carbon Intensity API, CC BY 4.0.
// https://api.carbonintensity.org.uk/intensity/2026-12-01T00:00Z/2026-12-31T00:00Z
// Selected complete UTC days, gCO2/kWh. No interpolation.
const archive = [
  ${days.map(row=>JSON.stringify(row)).join(",\n  ")}
];
const exampleJobs = [[28,48,5],[30,38,5],[32,48,6],[34,48,4],[35,46,3]]
  .map(([start,end,need], i) => ({start,end,need,id:i+1}));
const exampleGrid = archive.at(-1);
if (typeof module !== "undefined") module.exports = {exampleGrid, archive, exampleJobs};`);
