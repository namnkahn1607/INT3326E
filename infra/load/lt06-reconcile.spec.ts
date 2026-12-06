import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GpsProcessorService } from '../../apps/worker/src/consumer/gps-processor.service';
import { GpsSubscriber } from '../../apps/worker/src/consumer/gps.subscriber';
import { GpsWriterRepository } from '../../apps/worker/src/storage/gps-writer.repository';

interface Lt06Sample {
  id: string;
  eventId: string;
  lat: number;
  lng: number;
  offsetMs: number;
  receivedOffsetMs: number;
  expectedInHistory: boolean;
  expectedHistoryWinnerEventId: string;
}

interface Lt06Manifest {
  driverId: string;
  baseTimestampMs: number;
  samples: Lt06Sample[];
  expectedFinal: {
    historyCount: number;
    currentEventId: string;
    currentLat: number;
    currentLng: number;
    currentOffsetMs: number;
  };
}

describe('LT06 Manifest Reconciliation (NF08)', () => {
  it('replays lt06-manifest.json with first-write-wins history and monotonic current_locations', async () => {
    const manifestPath = resolve(process.cwd(), 'infra/load/lt06-manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Lt06Manifest;

    const processor = new GpsProcessorService();
    const repository = new GpsWriterRepository();
    const subscriber = new GpsSubscriber(processor, repository);

    for (const [index, sample] of manifest.samples.entries()) {
      let acked = false;
      let nacked = false;
      const clientTimestamp = manifest.baseTimestampMs + sample.offsetMs;
      const receivedAt = new Date(manifest.baseTimestampMs + sample.receivedOffsetMs).toISOString();

      await subscriber.handleIncomingMessage({
        id: `lt06_msg_${index}`,
        data: Buffer.from(
          JSON.stringify({
            eventId: sample.eventId,
            driverId: manifest.driverId,
            lat: sample.lat,
            lng: sample.lng,
            clientTimestamp,
            receivedAt,
          }),
          'utf8',
        ),
        ack: () => {
          acked = true;
        },
        nack: () => {
          nacked = true;
        },
      });

      expect(acked).toBe(true);
      expect(nacked).toBe(false);
    }

    expect(await repository.getHistoryCount(manifest.driverId)).toBe(manifest.expectedFinal.historyCount);

    const current = await repository.getLatestCurrentLocation(manifest.driverId);
    expect(current).not.toBeNull();
    expect(current!.eventId).toBe(manifest.expectedFinal.currentEventId);
    expect(current!.lat).toBe(manifest.expectedFinal.currentLat);
    expect(current!.lng).toBe(manifest.expectedFinal.currentLng);
    expect(current!.clientTimestamp).toBe(
      manifest.baseTimestampMs + manifest.expectedFinal.currentOffsetMs,
    );
  });
});
