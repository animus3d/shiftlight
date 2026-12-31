"use strict";

// Each vehicle can occupy at most one tap into the shared power budget per slot.
function plan(requests, intensity, capacity, mode = "carbon") {
  if (!Array.isArray(intensity) || !intensity.length || intensity.length > 48 ||
      intensity.some(v => !Number.isInteger(v) || v < 0 || v > 5000)) throw Error("Invalid intensity profile");
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 12) throw Error("Invalid site capacity");
  if (!Array.isArray(requests) || requests.length > 12 || requests.some(({start, end, need}) =>
    ![start, end, need].every(Number.isInteger) || start < 0 || start >= end ||
    end > intensity.length || need < 1 || need > intensity.length)) throw Error("Invalid vehicle window or demand");
  if (!["carbon", "early"].includes(mode)) throw Error("Unknown objective");

  const firstSlot = requests.length + 1;
  const sink = firstSlot + intensity.length;
  const graph = Array.from({length: sink + 1}, () => []);
  function connect(from, to, cap, cost) {
    const edge = {to, cap, cost, reverse: graph[to].length};
    graph[to].push({to: from, cap: 0, cost: -cost, reverse: graph[from].length});
    graph[from].push(edge);
    return edge;
  }

  const choices = requests.map(({start, end, need}, i) => {
    connect(0, i + 1, need, 0);
    const options = [];
    for (let t = start; t < end; t++) {
      options.push({slot: t, edge: connect(i + 1, firstSlot + t, 1, 0)});
    }
    return options;
  });
  intensity.forEach((v, t) => connect(firstSlot + t, sink, capacity, mode === "carbon" ? v : t));
  let filled = 0;
  let reachable;
  while (true) {
    // Reverse edges can cost less than zero: reassigning earlier matches is allowed.
    const dist = Array(sink + 1).fill(Infinity);
    const prev = Array(sink + 1);
    dist[0] = 0;
    const queue = [0];
    const queued = new Set(queue);
    for (let j = 0; j < queue.length; j++) {
      const v = queue[j];
      queued.delete(v);
      for (const edge of graph[v]) {
        if (edge.cap === 0 || dist[edge.to] <= dist[v] + edge.cost) continue;
        dist[edge.to] = dist[v] + edge.cost;
        prev[edge.to] = {v, edge};
        if (!queued.has(edge.to)) {
          queue.push(edge.to);
          queued.add(edge.to);
        }
      }
    }
    if (!prev[sink]) {
      reachable = dist.map(Number.isFinite);
      break;
    }
    for (let at = sink; at !== 0;) {
      const {v, edge} = prev[at];
      edge.cap--;
      graph[at][edge.reverse].cap++;
      at = v;
    }
    filled++;
  }

  const slots = choices.map(row => row.filter(x => x.edge.cap === 0).map(x => x.slot));
  const need = requests.reduce((n, r) => n + r.need, 0);
  // A cut certificate: reachable vehicles can only use these shared slots
  // plus their individual unit edges into the other slots.
  const vehicles = requests.map((_, i) => i).filter(i => reachable[i + 1]);
  const shared = intensity.map((_, t) => t).filter(t => reachable[firstSlot + t]);
  const individual = vehicles.reduce((n, i) => n + choices[i].filter(x => !reachable[firstSlot + x.slot]).length, 0);
  const cut = {vehicles, shared, individual, limit: shared.length * capacity + individual,
               demand: vehicles.reduce((n, i) => n + requests[i].need, 0)};
  return {slots, need, filled, cut};
}

function grams(result, readings) {
  return result.slots.flat().reduce((total, t) => total + readings[t] * 3.5, 0);
}

function parseGrid(rows, date) {
  const begin = Date.parse(`${date}T00:00:00Z`);
  const day = rows.filter(x => x.from.startsWith(date)).sort((a,b) => a.from.localeCompare(b.from));
  if (!Number.isFinite(begin) || day.length !== 48 || day.some((x, i) =>
    Date.parse(x.from) !== begin + 1800000 * i || Date.parse(x.to) !== begin + 1800000 * (i + 1) ||
    !Number.isInteger(x.intensity.forecast) || x.intensity.forecast < 0 || x.intensity.forecast > 5000)) {
    throw Error("Incomplete UTC day");
  }
  return {
    date, forecast: day.map(x => x.intensity.forecast),
    actual: day.every(x => Number.isInteger(x.intensity.actual) && x.intensity.actual >= 0 && x.intensity.actual <= 5000)
      ? day.map(x => x.intensity.actual) : null
  };
}

if (typeof module !== "undefined") module.exports = {plan, grams, parseGrid};
