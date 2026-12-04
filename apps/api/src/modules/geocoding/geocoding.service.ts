import { Inject, Injectable } from '@nestjs/common';
import { ApiProblem } from '../../common/api-problem';
import type { GeocodingResult } from './dto/geocoding.dto';

export const GOOGLE_MAPS_SERVER_KEY = Symbol('GOOGLE_MAPS_SERVER_KEY');
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const hanoi = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^thanh pho\s+/, '').replace(/\s+/g, '') === 'hanoi';
const unavailable = () => new ApiProblem(503, 'GEOCODING_UNAVAILABLE', 'Dịch vụ địa chỉ tạm thời chưa sẵn sàng.');

@Injectable()
export class GeocodingService {
  private readonly cache = new Map<string, { expires: number; value: unknown }>();
  private readonly limits = new Map<string, number>();
  private windowStart = Date.now();
  private total = 0;
  private active = 0;

  constructor(@Inject(GOOGLE_MAPS_SERVER_KEY) private readonly apiKey: string) {}

  private admit(uid: string): void {
    if (!this.apiKey) throw unavailable();
    if (Date.now() - this.windowStart >= 60_000) {
      this.windowStart = Date.now(); this.limits.clear(); this.total = 0;
    }
    const count = this.limits.get(uid) ?? 0;
    // Bound per-account usage and shared server-key exposure per API instance.
    if (count >= 30 || this.total >= 300 || this.active >= 4) {
      throw new ApiProblem(429, 'RATE_LIMIT_EXCEEDED', 'Đã đạt giới hạn tra địa chỉ. Vui lòng thử lại sau.');
    }
    this.limits.set(uid, count + 1); this.total++;
  }

  private async request(operation: 'autocomplete' | 'reverse' | 'place', params: Record<string, string>): Promise<unknown> {
    const key = operation + ':' + JSON.stringify(params);
    const saved = this.cache.get(key);
    if (saved && saved.expires > Date.now()) return saved.value;
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.search = new URLSearchParams({ ...params, key: this.apiKey, language: 'vi', region: 'vn' }).toString();
    this.active++;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error',
        credentials: 'omit', headers: { Accept: 'application/json' } });
      if (!response.ok) throw unavailable();
      const value: unknown = await response.json();
      if (!object(value) || !['OK', 'ZERO_RESULTS'].includes(String(value.status)) || !Array.isArray(value.results)) throw unavailable();
      if (this.cache.size >= 300) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(key, { expires: Date.now() + 300_000, value });
      return value;
    } catch {
      // Never propagate upstream URLs, response bodies or exception causes containing credentials.
      throw unavailable();
    } finally { this.active--; }
  }

  private map(value: unknown): GeocodingResult | null {
    if (!object(value)) return null;
    const components = Array.isArray(value.address_components) ? value.address_components.filter(object) : [];
    const part = (...types: string[]) => text(components.find(item => Array.isArray(item.types) && item.types.some(type => types.includes(String(type))))?.long_name);
    const city = part('administrative_area_level_1');
    if (!hanoi(city)) return null;
    const regions = [...new Set([part('sublocality_level_1', 'administrative_area_level_3'), part('administrative_area_level_2'), city].filter(Boolean))];
    const label = text(value.formatted_address), reference = text(value.place_id);
    const geometry = object(value.geometry) ? value.geometry : null, location = object(geometry?.location) ? geometry.location : null;
    if (!label || !reference || typeof location?.lat !== 'number' || !Number.isFinite(location.lat) || Math.abs(location.lat) > 90 ||
      typeof location.lng !== 'number' || !Number.isFinite(location.lng) || Math.abs(location.lng) > 180) return null;
    const street = [part('street_number'), part('route')].filter(Boolean).join(' ') || label.split(',')[0];
    return { id: reference, reference, label, point: { lat: location.lat, lng: location.lng }, address: { street, area: regions.join(', '), regions } };
  }

  async search(uid: string, query: string): Promise<GeocodingResult[]> {
    this.admit(uid);
    const value = await this.request('autocomplete', { address: query, components: 'country:VN', bounds: '20.5,105.2|21.45,106.1' });
    if (!object(value) || !Array.isArray(value.results)) throw unavailable();
    return value.results.map(item => this.map(item)).filter((item): item is GeocodingResult => !!item).slice(0, 5);
  }

  async reverse(uid: string, point: { lat: number; lng: number }): Promise<GeocodingResult | null> {
    this.admit(uid);
    const value = await this.request('reverse', { latlng: point.lat.toFixed(6) + ',' + point.lng.toFixed(6) });
    if (!object(value) || !Array.isArray(value.results)) throw unavailable();
    return value.results.map(item => this.map(item)).find(item => !!item) ?? null;
  }

  async place(uid: string, reference: string): Promise<GeocodingResult> {
    this.admit(uid);
    const value = await this.request('place', { place_id: reference });
    if (!object(value) || !Array.isArray(value.results)) throw unavailable();
    const result = value.results.map(item => this.map(item)).find(item => !!item);
    if (!result) throw unavailable();
    return result;
  }
}
