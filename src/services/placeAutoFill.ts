import { SpotCategory, SpotTag } from '../types/trip';
import { BUSAN_QUICK_DB, CuratedPlaceEntry } from '../data/busanQuickDb';
import { haversineKm } from '../utils/tripUtils';

export interface PlaceAutoFillResult {
  id: string;
  source: 'curated' | 'osm';
  title: string;
  localName?: string;
  category: SpotCategory;
  transport?: string;
  address?: string;
  lat?: number;
  lng?: number;
  durationMins: number;
  cost?: number;
  tags: SpotTag[];
  note?: string;
  link?: string;
}

export function searchCuratedBusanPlaces(query: string): PlaceAutoFillResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored: Array<{ entry: CuratedPlaceEntry; score: number }> = [];
  for (const entry of BUSAN_QUICK_DB) {
    const haystack = [entry.title, entry.localName, ...entry.aliases, entry.category, entry.note]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) continue;
    let score = 1;
    if (entry.title.toLowerCase().includes(q)) score += 5;
    if (entry.localName.toLowerCase().includes(q)) score += 5;
    if (entry.aliases.some((a) => a.toLowerCase().includes(q))) score += 4;
    scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 5).map(({ entry }) => ({
    id: entry.id,
    source: 'curated',
    title: entry.title,
    localName: entry.localName,
    category: entry.category,
    transport: entry.transport,
    address: entry.address,
    lat: entry.lat,
    lng: entry.lng,
    durationMins: entry.durationMins,
    cost: entry.cost,
    tags: entry.tags,
    note: entry.note,
    link: entry.link,
  }));
}

function inferCategoryFromOsm(
  osmClass: string,
  osmType: string,
  name: string
): { category: SpotCategory; durationMins: number } {
  const combo = `${osmClass} ${osmType} ${name}`.toLowerCase();
  if (/cafe|coffee|bakery|dessert|ice_cream|咖啡|甜點|貝果|蛋糕/.test(combo)) {
    return { category: '咖啡廳', durationMins: 70 };
  }
  if (/restaurant|fast_food|food_court|bar|pub|市場|餐廳|烤肉|湯飯|麵|食堂|醬蟹|魚糕|豬腳/.test(combo)) {
    return { category: '美食', durationMins: 75 };
  }
  if (/spa|sauna|bath|hot_spring|汗蒸|溫泉/.test(combo)) {
    return { category: '汗蒸幕', durationMins: 150 };
  }
  if (/hotel|hostel|motel|guest_house|飯店|酒店|民宿/.test(combo)) {
    return { category: '住宿', durationMins: 60 };
  }
  if (/shop|mall|department_store|supermarket|outlet|百貨|商街|大創|olive/.test(combo)) {
    return { category: '購物', durationMins: 90 };
  }
  if (/station|airport|ferry|terminal|機場|車站|地鐵/.test(combo)) {
    return { category: '交通', durationMins: 30 };
  }
  return { category: '景點', durationMins: 90 };
}

interface NominatimItem {
  place_id: number;
  lat: string;
  lon: string;
  category?: string;
  class?: string;
  type?: string;
  name?: string;
  display_name: string;
  address?: Record<string, string>;
  extratags?: Record<string, string>;
  namedetails?: Record<string, string>;
}

async function queryNominatim(q: string): Promise<NominatimItem[]> {
  const url =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&addressdetails=1&namedetails=1&extratags=1&accept-language=zh-TW,ko,ja,en&q=` +
    encodeURIComponent(q);
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: ctrl?.signal,
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? (data as NominatimItem[]) : [];
  } catch {
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchWikiSummaryZh(title: string): Promise<string | null> {
  const clean = title.replace(/[（(].*?[）)]/g, '').trim();
  if (!clean || clean.length < 2) return null;
  try {
    const url = `https://zh.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clean)}`;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
    try {
      const res = await fetch(url, { signal: ctrl?.signal });
      if (!res.ok) return null;
      const json = (await res.json()) as { extract?: string; type?: string };
      if (json?.type === 'disambiguation' || !json?.extract) return null;
      const firstTwo = json.extract.split(/[。！？]/).filter(Boolean).slice(0, 2).join('。');
      return firstTwo ? `${firstTwo}。` : null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

/**
 * Finds the nearest subway/metro station within ~1.4km via free Overpass API (zero key!).
 */
export async function findNearestSubway(lat: number, lng: number): Promise<string | null> {
  const query = `[out:json][timeout:6];node(around:1400,${lat},${lng})["railway"~"^(station|subway_entrance)$"];out body 8;`;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 4500) : null;
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
      signal: ctrl?.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      elements?: Array<{ lat?: number; lon?: number; tags?: Record<string, string> }>;
    };
    const elems = (json?.elements || []).filter((e) => e.lat && e.lon && e.tags?.name);
    if (elems.length === 0) return null;

    let best: { name: string; km: number } | null = null;
    for (const el of elems) {
      const km = haversineKm({ lat, lng }, { lat: el.lat!, lng: el.lon! });
      const zhName = el.tags?.['name:zh'] || el.tags?.['name:zh-Hant'] || el.tags?.name || '';
      const koName = el.tags?.['name:ko'] || '';
      const label =
        koName && koName !== zhName ? `${zhName} (${koName})` : zhName;
      if (!best || km < best.km) {
        best = { name: label, km };
      }
    }
    if (!best) return null;
    const meters = Math.round(best.km * 1000);
    const walkMins = Math.max(1, Math.round(meters / 75));
    return `近地鐵／車站 ${best.name}（約 ${meters}m，步行 ${walkMins} 分）`;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function formatCleanAddress(item: NominatimItem): string {
  const addr = item.address;
  if (!addr) return item.display_name;
  const parts = [
    addr.city || addr.county || addr.state,
    addr.borough || addr.suburb || addr.quarter,
    addr.road,
    addr.house_number,
  ].filter(Boolean);
  return parts.length >= 2 ? parts.join(' ') : item.display_name;
}

/**
 * 100% Keyless Smart Place Auto-Fill:
 * 1) Instant Busan Curated DB match
 * 2) Live OpenStreetMap Nominatim lookup (auto-appends destination context like "釜山" / "Busan")
 */
export async function smartSearchPlaces(
  query: string,
  destinationHint = ''
): Promise<PlaceAutoFillResult[]> {
  const q = query.trim();
  if (!q) return [];

  const curatedHits = searchCuratedBusanPlaces(q);

  // Build smart Nominatim queries (try destination-scoped first so Busan/Tokyo places rank #1)
  const destToken = destinationHint.replace(/韓國|日本|台灣/g, '').trim().split(/\s+/)[0] || '';
  const scopedQuery =
    destToken && !q.toLowerCase().includes(destToken.toLowerCase()) ? `${destToken} ${q}` : q;

  let osmItems = await queryNominatim(scopedQuery);
  if (osmItems.length === 0 && scopedQuery !== q) {
    osmItems = await queryNominatim(q);
  }

  const osmMapped: PlaceAutoFillResult[] = osmItems
    .map((item) => {
      const lat = Math.round(parseFloat(item.lat) * 10000) / 10000;
      const lng = Math.round(parseFloat(item.lon) * 10000) / 10000;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

      const nd = item.namedetails || {};
      const localName = nd['name:ko'] || nd['name:ja'] || nd.name || '';
      const displayTitle =
        nd['name:zh-Hant'] ||
        nd['name:zh'] ||
        item.name ||
        item.display_name.split(',')[0].trim();

      const inferred = inferCategoryFromOsm(
        item.category || item.class || '',
        item.type || '',
        `${displayTitle} ${localName}`
      );
      const hours = item.extratags?.opening_hours;
      const district = item.address?.borough || item.address?.suburb || item.address?.city || '';

      return {
        id: `osm-${item.place_id}`,
        source: 'osm' as const,
        title: displayTitle,
        localName: localName && localName !== displayTitle ? localName : undefined,
        category: inferred.category,
        transport: district ? `${district}周邊` : undefined,
        address: formatCleanAddress(item),
        lat,
        lng,
        durationMins: inferred.durationMins,
        tags: [] as SpotTag[],
        note: hours ? `營業時間（OSM）：${hours}` : undefined,
        link: item.extratags?.website || item.extratags?.['contact:website'] || undefined,
      } as PlaceAutoFillResult;
    })
    .filter((x): x is PlaceAutoFillResult => Boolean(x));

  // Deduplicate OSM hits already covered by Curated DB
  const dedupOsm = osmMapped.filter(
    (o) =>
      !curatedHits.some(
        (c) =>
          (c.lat && o.lat && haversineKm({ lat: c.lat, lng: c.lng! }, { lat: o.lat, lng: o.lng! }) < 0.25) ||
          c.title.includes(o.title) ||
          (c.localName && o.localName && c.localName.includes(o.localName))
      )
  );

  return [...curatedHits, ...dedupOsm].slice(0, 6);
}

/**
 * Enriches a selected OSM result with nearest subway station + Traditional Chinese Wikipedia intro (all keyless!).
 */
export async function enrichOsmPlace(
  place: PlaceAutoFillResult
): Promise<PlaceAutoFillResult> {
  if (place.source === 'curated') return place;
  const [subway, wiki] = await Promise.all([
    typeof place.lat === 'number' && typeof place.lng === 'number'
      ? findNearestSubway(place.lat, place.lng)
      : Promise.resolve(null),
    fetchWikiSummaryZh(place.title),
  ]);
  const noteParts = [wiki, place.note].filter(Boolean);
  return {
    ...place,
    transport: subway || place.transport,
    note: noteParts.length > 0 ? noteParts.join('\n') : place.note,
  };
}
