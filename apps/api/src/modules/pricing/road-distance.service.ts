import { Injectable } from '@nestjs/common';
import { ApiProblem } from '../../common/api-problem';
import { upstreamJson } from '../../common/upstream-json';
import type { Coordinates } from '../shipments/dto/create-shipment.dto';

export interface RoadRoute { distanceMeters: number; durationSeconds: number; points: Coordinates[] }
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const unavailable = () => new ApiProblem(503, 'ROUTE_UNAVAILABLE', 'Chưa tính được tuyến đường. Hãy thử lại hoặc chọn điểm khác.');

@Injectable()
export class RoadDistanceService {
  get monthlyLimit(): number {
    const raw = process.env.VIETMAP_ROUTES_MONTHLY_LIMIT ?? '1000';
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) > 1000000) {
      throw new ApiProblem(503, 'ROUTING_NOT_CONFIGURED', 'Invalid routing quota');
    }
    return Number(raw);
  }
  get source(): 'VIETMAP_MOTORCYCLE' { return 'VIETMAP_MOTORCYCLE'; }

  private async request(origin: Coordinates, destination: Coordinates): Promise<Record<string, unknown>> {
    const key = process.env.VIETMAP_API_KEY?.trim();
    if (!key) throw new ApiProblem(503, 'ROUTING_NOT_CONFIGURED', 'Chưa cấu hình dịch vụ chỉ đường.');
    const url = new URL('https://maps.vietmap.vn/api/route/v4');
    // Hai tham số point giữ thứ tự điểm xuất phát → điểm đến; không dùng đường chim bay.
    url.search = new URLSearchParams([
      ['apikey', key], ['point', origin.lat + ',' + origin.lng], ['point', destination.lat + ',' + destination.lng],
      ['vehicle', 'motorcycle'], ['points_encoded', 'false'],
    ]).toString();
    try {
      const value = await upstreamJson(await fetch(url, { signal: AbortSignal.timeout(7000), redirect: 'error',
        credentials: 'omit', headers: { Accept: 'application/json' } }), 1048576);
      if (!object(value) || value.code !== 'OK' || !Array.isArray(value.paths) || !object(value.paths[0])) throw unavailable();
      const path = value.paths[0];
      if (typeof path.distance !== 'number' || !Number.isFinite(path.distance) || path.distance < 0 || path.distance > 50_000_000) throw unavailable();
      return path;
    } catch {
      // URL VIETMAP chứa key: chỉ trả lỗi nghiệp vụ, không ghi lỗi gốc ra log.
      throw unavailable();
    }
  }
  async distance(pickup: Coordinates, dropoff: Coordinates): Promise<number> {
    return (await this.request(pickup, dropoff)).distance as number;
  }
  async route(origin: Coordinates, destination: Coordinates): Promise<RoadRoute> {
    const path = await this.request(origin, destination);
    const geometry = object(path.points) ? path.points : null;
    const coordinates = geometry?.coordinates;
    if (typeof path.time !== 'number' || !Number.isFinite(path.time) || path.time < 0 || path.time > 2_592_000_000 ||
        geometry?.type !== 'LineString' || !Array.isArray(coordinates) || coordinates.length < 2 || coordinates.length > 20000 ||
        !coordinates.every(point => Array.isArray(point) && point.length === 2 &&
          typeof point[0] === 'number' && Number.isFinite(point[0]) && Math.abs(point[0]) <= 180 &&
          typeof point[1] === 'number' && Number.isFinite(point[1]) && Math.abs(point[1]) <= 90)) throw unavailable();
    // GeoJSON dùng [kinh độ, vĩ độ]; UI dùng {lat, lng}.
    return { distanceMeters: path.distance as number, durationSeconds: Math.round(path.time / 1000),
      points: coordinates.map(point => ({ lat: point[1] as number, lng: point[0] as number })) };
  }
}
