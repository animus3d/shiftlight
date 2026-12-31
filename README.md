# Shiftlight

**Can five vans leave on time if a charging bay fails?** Shiftlight answers first, then looks for lower-carbon slots. Open [index.html](index.html) locally in a modern browser. All schedules, CSV exports and the 24-day audit work offline. There is no installation, telemetry, hardware access, account or web server.

[Demo video](demo.mp4) · [Six-slide pitch](pitch.pdf) · [Accessible deck source](pitch.html) · [Solver](solver.js) · [Tests](solver.test.js)

![Dispatch board for five fictional vans sharing two simultaneous 7 kW sessions](board.png)

## A one-minute walkthrough

1. The 30 December replay serves **23 blocks, 80.5 kWh**. Switch between **Earliest** and **Lower CO₂**. Both satisfy every deadline, including Van 2 at 19:00 UTC. Select any intensity bar to see the actual assignment and the forecast error.
2. Choose **Try one bay**. Only 20 blocks can fit. The planner identifies the constrained group, reports **10.5 kWh missing**, and suppresses percentage comparisons rather than crediting undelivered energy.
3. Reset. In the calendar choose **3 December**. The lower forecast score produced **189 g more** on the estimated outturn. Adjust a vehicle’s windows or requested blocks and the entire audit recomputes.
4. Export the active plan to CSV. It lists date, UTC interval, vehicle, kWh, forecast, estimated actual if available, policy, session cap and missing blocks for that vehicle. The last field is repeated per vehicle; do not sum it across rows. A completely unserved van gets a zero-energy row. `24:00` means the following midnight.

## Algorithm

The browser solves two integer min-cost maximum-flow problems. A source supplies each vehicle’s requested block count. A vehicle has a unit arc to every eligible half-hour `[arrival, departure)`; this forbids simultaneous charging of the same vehicle twice. Slot-to-sink capacities encode the shared site limit. Successive shortest augmenting paths include reverse arcs, so early matches can be undone when a less flexible vehicle needs the same slot.

First maximise delivered blocks. Then minimise either forecast intensity or slot indices summed over assigned blocks. This earliest comparator is a globally optimised baseline, not an intentionally weak first-come queue. Every block is 7 kW × 0.5 h = 3.5 kWh. The score is `3.5 × Σ intensity` in grams of CO₂. Only the comparison after scheduling reads estimated actuals.

On failure, take the vehicles and slots reachable from the source in the final residual network. That group can receive at most `reachable slots × site capacity` plus one unit per eligible arc from the group to an unreachable slot. Subtract this bound from group demand to verify the shortfall. This is a capacity certificate, not a recommendation about which vehicle should lose service. No fairness rule is assumed.

## Reproducible replay

Five fictional requests repeat on every complete UTC day between 1–30 December 2026. **24 paired days** at 80.5 kWh each = 1,932 kWh per policy. Days 12–13 lack complete estimated actuals; 19–22 lack complete intervals. No imputations. Both plans always deliver the full request at the default two-session capacity.

| Score | Earliest | Lower forecast | Relative difference |
|---|---:|---:|---:|
| Forecast × kWh | 278.4145 kg | 256.5815 kg | −7.84% |
| Estimated actual × kWh | 283.1115 kg | 257.7085 kg | −8.97% |

Estimated outturn: 18 days lower, 3 equal and 3 higher. These are retrospective national-average intensity estimates on one example fleet, not measured emissions reductions or a prospective trial. The API archive does not establish what forecast was available before each shift. Missing-day selection, interval timing, regional conditions, vehicle availability, energy losses, tariff effects and marginal generation all matter in practice.

**Data credit:** [National Energy System Operator, GB Carbon Intensity API](https://api.carbonintensity.org.uk/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), retrieved 31 December 2026. Forecasts and estimated actuals selected, validated and grouped into UTC days in [grid.js](grid.js). “Load tomorrow” fetches the next UTC day directly from the same API; only the date range is sent. Unavailable, incomplete or invalid forecasts leave the current plan intact. The historical calendar remains a separate audit of the same requests.

```sh
# Node 20+; no packages. Includes 200 exhaustive small-instance comparisons.
node --test solver.test.js
node replay.js

# Optional data refresh: compare before replacing. Source revisions can change results.
curl -fsS 'https://api.carbonintensity.org.uk/intensity/2026-12-01T00:00Z/2026-12-31T00:00Z' |
  node archive.js > candidate-grid.js
diff -u grid.js candidate-grid.js
```

## Scope and next test

Prototype only: 1–12 vehicles, one UTC day, interruptible constant-rate loads, enough connected sockets and a constant power bound. No live dispatch, charging guarantees, overnight windows, network constraints, loss or battery taper model. The next test is a consented shadow deployment: freeze real forecasts before the shift, measure departure misses and metered energy, and compare against the depot's real practice before considering control. AI assistance was used to develop and test the prototype and produce its presentation.
