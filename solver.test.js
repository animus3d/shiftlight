const assert = require("node:assert/strict");
const {test} = require("node:test");
const {plan, grams, parseGrid} = require("./solver");
const {exampleGrid:grid, archive, exampleJobs} = require("./grid");

test("a narrow window can displace a flexible earlier assignment", () => {
  const result = plan([{start:0,end:3,need:1}, {start:0,end:1,need:1}], [10,90,20], 1);
  assert.deepEqual(result.slots, [[2],[0]]);
  assert.equal(grams(result, [10,90,20]), 105);
});

test("one van cannot double-charge, and the residual cut proves exactly the shortfall", () => {
  const p = plan([{start:0,end:1,need:2}], [40,10], 3);
  assert.equal(p.filled, 1);
  assert.equal(p.cut.demand - p.cut.limit, 1);
  assert.throws(() => plan([{start:0,end:0,need:1}], [10], 1));
  assert.throws(() => plan([], [1,null], 1));
});

test("200 small joint schedules match exhaustive search for both objectives", () => {
  let seed = 87;
  function rnd(n) { seed = (seed * 16807) % 2147483647; return seed % n; }
  for (let k = 0; k < 200; k++) {
    const cost = Array.from({length:4}, () => rnd(21));
    const jobs = Array.from({length:3}, () => {
      const start = rnd(4);
      return {start, end:start+1+rnd(4-start), need:1+rnd(3)};
    });
    const cap = 1+rnd(2);
    let best = -1, carbon = Infinity, early = Infinity;
    function brute(i, load) {
      if (i === jobs.length) {
        const total = load.reduce((a,b) => a+b);
        if (total > best) { best = total; carbon = early = Infinity; }
        if (total === best) {
          carbon = Math.min(carbon, load.reduce((a,v,t) => a+v*cost[t],0));
          early = Math.min(early, load.reduce((a,v,t) => a+v*t,0));
        }
        return;
      }
      const {start,end,need} = jobs[i];
      for (let mask = 0; mask < 1 << (end-start); mask++) {
        const updated = [...load];
        let n = 0;
        for (let t=start; t<end; t++) if (mask & (1 << (t-start))) { updated[t]++; n++; }
        if (n <= need && Math.max(...updated) <= cap) brute(i+1,updated);
      }
    }
    brute(0,[0,0,0,0]);
    for (const mode of ["carbon","early"]) {
      const p = plan(jobs,cost,cap,mode);
      assert.equal(p.filled,best);
      assert.equal(p.cut.demand-p.cut.limit,p.need-best);
      assert.equal(p.slots.flat().reduce((n,t) => n+(mode==="carbon"?cost[t]:t),0), mode==="carbon"?carbon:early);
    }
  }
});

test("a boundary row from yesterday is ignored; gaps, duplicates and missing forecasts are rejected", () => {
  const day = Date.parse("2026-12-30T00:00Z");
  const time = i => new Date(day+i*1800000).toISOString();
  const rows = grid.forecast.map((forecast,i) => ({from:time(i),to:time(i+1),intensity:{forecast,actual:grid.actual[i]}}));
  assert.deepEqual(parseGrid([{from:time(-1)}, ...rows],grid.date),grid);
  assert.throws(() => parseGrid(rows.slice(1),grid.date));
  assert.throws(() => parseGrid([rows[1],...rows.slice(1)],grid.date));
  rows[0].intensity.actual=null;
  assert.equal(parseGrid(rows,grid.date).actual,null);
  rows[0].intensity.forecast=null;
  assert.throws(() => parseGrid(rows,grid.date));
});

test("each archived comparison respects windows and plug limits; forecast gains need not survive outturn", () => {
  let reversal = false;
  for (const {forecast,actual} of archive) {
    const lower = plan(exampleJobs,forecast,2);
    const early = plan(exampleJobs,forecast,2,"early");
    for (const schedule of [lower, early]) {
      const load = Array(48).fill(0);
      schedule.slots.forEach((slots,i) => {
        const {start,end,need}=exampleJobs[i];
        assert.equal(new Set(slots).size,need);
        for (const t of slots) {
          assert.ok(start <= t && t < end);
          assert.ok(++load[t] <= 2);
        }
      });
    }
    assert.ok(grams(lower,forecast) <= grams(early,forecast));
    if (grams(lower,actual) > grams(early,actual)) reversal = true;
  }
  assert.ok(reversal);
});
