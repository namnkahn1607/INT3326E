import { describe, expect, it } from 'vitest';
import { rankDrivers, type DispatchCandidate } from './dispatch-algorithm';
const now = Date.parse('2026-12-04T00:00:00Z');
const pickup = { lat: 21, lng: 105 };
const driver = (change: Partial<DispatchCandidate> = {}): DispatchCandidate => ({ id: 'driver', lat: 21.001, lng: 105, activeCount: 0,
  clientTimestamp: new Date(now - 1000), receivedAt: new Date(now), expiresAt: new Date(now + 45000), lastAssignedAt: null, ...change });
describe('Deterministic automatic dispatch rules', () => {
  it('ranks nearest first within the eligible capacity, then load, fairness and ID for ties', () => {
    const rows = rankDrivers(pickup, [driver({ id: 'far', lat: 21.02 }), driver({ id: 'busy', activeCount: 2 }),
      driver({ id: 'recent', lastAssignedAt: new Date(now) }), driver({ id: 'b' }), driver({ id: 'a' })], now);
    expect(rows.map(row => row.id)).toEqual(['a','b','recent','busy','far']);
  });
  it.each([{ lat: 22 }, { activeCount: 3 }, { activeCount: -1 }, { activeCount: 1.5 }, { lat: Number.NaN }, { lng: 181 },
    { clientTimestamp: new Date(now - 30001) }, { receivedAt: new Date(now + 1) }, { expiresAt: new Date(now) },
    { clientTimestamp: new Date(now + 1) }, { clientTimestamp: 'invalid' }])('excludes unsafe or unavailable candidates %j', change => {
    expect(rankDrivers(pickup, [driver(change)], now)).toEqual([]);
  });
  it('accepts GPS at exactly the 30-second boundary and rejects an old client sample received now', () => {
    expect(rankDrivers(pickup, [driver({ clientTimestamp: new Date(now - 30000), receivedAt: new Date(now - 30000) })], now)).toHaveLength(1);
    expect(rankDrivers(pickup, [driver({ clientTimestamp: new Date(now - 30001) })], now)).toHaveLength(0);
  });
  it('does not mutate candidate data', () => { const input = [driver({ id: 'b' }), driver({ id: 'a' })]; rankDrivers(pickup, input, now); expect(input.map(d => d.id)).toEqual(['b','a']); });
});
