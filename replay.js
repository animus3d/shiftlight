"use strict";
const {archive,exampleJobs} = require("./grid");
const {plan,grams} = require("./solver");
const totals=[0,0,0,0], outcomes=[0,0,0];
let kWh=0;
console.log("date,earlyForecast_g,lowerForecast_g,earlyActual_g,lowerActual_g");
for (const {date,forecast,actual} of archive) {
  const early=plan(exampleJobs,forecast,2,"early");
  const lower=plan(exampleJobs,forecast,2);
  if (early.filled!==early.need || lower.filled!==lower.need) throw Error(`Incomplete plan for ${date}`);
  const values=[grams(early,forecast),grams(lower,forecast),grams(early,actual),grams(lower,actual)];
  console.log([date,...values].join(","));
  values.forEach((v,i)=>totals[i]+=v);
  outcomes[Math.sign(values[3]-values[2])+1]++;
  kWh+=3.5*lower.filled;
}
console.log(["TOTAL",...totals].join(","));
console.error(`${kWh} kWh each. Outturn: ${outcomes[0]} lower, ${outcomes[1]} tied, ${outcomes[2]} higher.`);
