import { Inject, Injectable } from '@nestjs/common';
import { ApiProblem } from '../../common/api-problem';
import { upstreamJson } from '../../common/upstream-json';
import type { GeocodingResult } from './dto/geocoding.dto';

export const VIETMAP_SERVER_KEY = Symbol('VIETMAP_SERVER_KEY');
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

  constructor(@Inject(VIETMAP_SERVER_KEY) private readonly apiKey: string) {}

  private admit(uid: string): void {
    if (!this.apiKey) throw unavailable();
    if (Date.now() - this.windowStart >= 60_000) {
      this.windowStart = Date.now(); this.limits.clear(); this.total = 0;
    }
    const count = this.limits.get(uid) ?? 0;
    // Giới hạn lượt tra theo tài khoản và số request đang chạy trên mỗi API instance.
    if (count >= 30 || this.total >= 300 || this.active >= 4) {
      throw new ApiProblem(429, 'RATE_LIMIT_EXCEEDED', 'Đã đạt giới hạn tra địa chỉ. Vui lòng thử lại sau.');
    }
    this.limits.set(uid, count + 1); this.total++;
  }

  private async request(operation: 'autocomplete' | 'reverse' | 'place', params: Record<string, string>): Promise<unknown> {
    const key = operation + ':' + JSON.stringify(params);
    const saved = this.cache.get(key);
    if (saved && saved.expires > Date.now()) return saved.value;
    const url = new URL('https://maps.vietmap.vn/api/' + operation + '/v4');
    url.search = new URLSearchParams({ ...params, apikey: this.apiKey }).toString();
    this.active++;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error',
        credentials: 'omit', headers: { Accept: 'application/json' } });
      const value = await upstreamJson(response, 262144);
      if (operation === 'place' ? !this.map(value, params.refid)?.point : !Array.isArray(value)) throw unavailable();
      if (this.cache.size >= 300) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(key, { expires: Date.now() + 300_000, value });
      return value;
    } catch {
      // Không trả URL, body hoặc nguyên nhân lỗi của nhà cung cấp vì có thể chứa key.
      throw unavailable();
    } finally { this.active--; }
  }

  private map(value: unknown, selectedReference?: string): GeocodingResult | null {
    if (!object(value)) return null;
    const boundaries = Array.isArray(value.boundaries) ? value.boundaries.filter(object) : [];
    const region = (type: number, field: string) => text(boundaries.find(item => item.type === type)?.full_name) || text(value[field]);
    const city = region(0, 'city');
    if (!hanoi(city)) return null;
    const regions = [...new Set([region(2, 'ward'), region(1, 'district'), city].filter(Boolean))];
    const label = text(value.display), reference = text(value.ref_id) || selectedReference || '';
    if (!label || !reference) return null;
    const lat = value.lat, lng = value.lng;
    const hasCoordinates = lat !== undefined || lng !== undefined;
    const validCoordinates = typeof lat === 'number' && Number.isFinite(lat) && Math.abs(lat) <= 90 &&
      typeof lng === 'number' && Number.isFinite(lng) && Math.abs(lng) <= 180;
    if (hasCoordinates && !validCoordinates) return null;
    const street = [text(value.hs_num), text(value.street)].filter(Boolean).join(' ') || text(value.name) || label.split(',')[0];
    return { id: reference, reference, label, ...(validCoordinates ? { point: { lat, lng } } : {}),
      address: { street, area: regions.join(', '), regions } };
  }

  async search(uid: string, query: string): Promise<GeocodingResult[]> {
    this.admit(uid);
    // Giữ địa chỉ ba cấp để khớp danh mục quận/phường hiện có trong form.
    const value = await this.request('autocomplete', { text: query, focus: '21.0285,105.8342', display_type: '2' });
    return (value as unknown[]).map(item => this.map(item)).filter((item): item is GeocodingResult => !!item).slice(0, 5);
  }

  async reverse(uid: string, point: { lat: number; lng: number }): Promise<GeocodingResult | null> {
    this.admit(uid);
    const value = await this.request('reverse', { lat: point.lat.toFixed(6), lng: point.lng.toFixed(6), display_type: '2' });
    return (value as unknown[]).map(item => this.map(item)).find(item => !!item?.point) ?? null;
  }

  async place(uid: string, reference: string): Promise<GeocodingResult> {
    this.admit(uid);
    const result = this.map(await this.request('place', { refid: reference }), reference);
    if (!result?.point) throw unavailable();
    return result;
  }
}
