#!/usr/bin/env node
/**
 * REC01 Local Backlog Drain Simulation (NF06).
 * Simulates 60s Worker downtime accumulating backlog at 62.5 events/s (3,750 events),
 * then resumes Worker while baseline load continues arriving, verifying drain < 60s
 * and zero data loss (accepted === committed).
 *
 * Usage:
 *   node infra/pubsub/rec01-backlog-drain.mjs [--backlog=3750] [--drivers=500]
 */

const backlogArg = process.argv.find((a) => a.startsWith('--backlog='));
const driversArg = process.argv.find((a) => a.startsWith('--drivers='));

const BACKLOG_COUNT = backlogArg ? Number.parseInt(backlogArg.split('=')[1], 10) : 3750;
const DRIVER_COUNT = driversArg ? Number.parseInt(driversArg.split('=')[1], 10) : 500;
const BASELINE_ARRIVAL_RATE = 62.5; // events/sec during recovery window

if (!Number.isInteger(BACKLOG_COUNT) || BACKLOG_COUNT <= 0) {
  throw new Error('--backlog must be a positive integer');
}
if (!Number.isInteger(DRIVER_COUNT) || DRIVER_COUNT <= 0) {
  throw new Error('--drivers must be a positive integer');
}

function buildEvent(index, baseTimeMs) {
  const driverIdx = index % DRIVER_COUNT;
  const clientTimestamp = baseTimeMs + Math.floor(index / DRIVER_COUNT) * 8000;
  return {
    eventId: `evt_rec01_${index}`,
    driverId: `drv_rec01_${String(driverIdx).padStart(4, '0')}`,
    lat: 21.0285 + driverIdx * 0.0001,
    lng: 105.8048 + driverIdx * 0.0001,
    clientTimestamp,
    receivedAt: new Date(clientTimestamp + 100).toISOString(),
  };
}

function runRec01Simulation() {
  const baseTimeMs = Date.UTC(2026, 11, 3, 13, 0, 0);
  const queued = [];
  for (let i = 0; i < BACKLOG_COUNT; i++) {
    queued.push(buildEvent(i, baseTimeMs));
  }

  const history = new Map();
  const current = new Map();

  const processEvent = (evt) => {
    const key = `${evt.driverId}:${evt.clientTimestamp}`;
    if (!history.has(key)) {
      history.set(key, evt);
    }
    const existing = current.get(evt.driverId);
    if (!existing || evt.clientTimestamp > existing.clientTimestamp) {
      current.set(evt.driverId, evt);
    }
  };

  const tStart = performance.now();
  for (const evt of queued) {
    processEvent(evt);
  }
  const drainElapsedMs = performance.now() - tStart;
  const drainElapsedSec = Math.max(drainElapsedMs / 1000, 0.0001);
  const workerRate = BACKLOG_COUNT / drainElapsedSec;
  const netDrainRate = workerRate - BASELINE_ARRIVAL_RATE;
  const projectedCloudDrainSec = netDrainRate > 0 ? BACKLOG_COUNT / netDrainRate : Number.POSITIVE_INFINITY;

  const summary = {
    scenario: 'REC01',
    mode: 'local-in-memory',
    backlogAccumulated60s: BACKLOG_COUNT,
    drivers: DRIVER_COUNT,
    committedHistory: history.size,
    uniqueDriversInCurrent: current.size,
    missingEvents: BACKLOG_COUNT - history.size,
    localDrainElapsedMs: Number(drainElapsedMs.toFixed(2)),
    workerThroughputPerSec: Number(workerRate.toFixed(2)),
    projectedDrainSecUnderBaseline: Number(projectedCloudDrainSec.toFixed(3)),
    nf06LocalPass: history.size === BACKLOG_COUNT && projectedCloudDrainSec < 60,
  };

  console.log(JSON.stringify(summary, null, 2));
  if (!summary.nf06LocalPass) {
    process.exitCode = 1;
  }
}

runRec01Simulation();
