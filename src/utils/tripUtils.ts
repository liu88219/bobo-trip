import {
  ComputedSpot,
  CURRENCY_META,
  CurrencyCode,
  SpotItem,
  TripDay,
  TripPlan,
} from '../types/trip';

export function parseTimeToMins(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return 9 * 60;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

export function formatMinsToTime(totalMins: number): string {
  const safe = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function reorderList<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return [...list];
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export interface WishlistScheduleSuggestion {
  spot: SpotItem;
  recommendedDayId: string;
  recommendedDayLabel: string;
  distanceKm: number | null;
  reason: string;
  selected: boolean;
}

/**
 * Recommends the best Day for each Wishlist spot based on:
 * 1) Real Haversine proximity to existing spots on each day
 * 2) Day workload balance (lightly penalizes overcrowded days)
 * 3) Keyword/area match fallback when coordinates aren't set yet
 */
export function recommendWishlistSchedule(trip: TripPlan): WishlistScheduleSuggestion[] {
  const wishlist = trip.wishlist || [];
  const activeDays = trip.days.filter((d) => !d.isBackup);
  if (activeDays.length === 0 || wishlist.length === 0) return [];

  const simulatedCounts = new Map<string, number>();
  activeDays.forEach((d) => simulatedCounts.set(d.id, d.spots.length));

  return wishlist.map((spot) => {
    let bestDay = activeDays[0];
    let bestScore = Infinity;
    let bestDistKm: number | null = null;
    let bestNearestName = '';

    const hasCoord = typeof spot.lat === 'number' && typeof spot.lng === 'number';
    const spotText = `${spot.title} ${spot.localName || ''} ${spot.address || ''} ${spot.transport || ''}`.toLowerCase();

    for (const day of activeDays) {
      const load = simulatedCounts.get(day.id) || 0;
      const loadPenalty = Math.max(0, load - 4) * 1.4; // avoid stuffing >4-5 stops into one day

      if (hasCoord) {
        const dayPts = day.spots.filter(
          (s) => typeof s.lat === 'number' && typeof s.lng === 'number'
        );
        if (dayPts.length > 0) {
          let minD = Infinity;
          let nearestTitle = '';
          for (const dp of dayPts) {
            const d = haversineKm({ lat: spot.lat!, lng: spot.lng! }, { lat: dp.lat!, lng: dp.lng! });
            if (d < minD) {
              minD = d;
              nearestTitle = dp.title;
            }
          }
          const score = minD + loadPenalty;
          if (score < bestScore) {
            bestScore = score;
            bestDay = day;
            bestDistKm = Math.round(minD * 10) / 10;
            bestNearestName = nearestTitle;
          }
          continue;
        }
      }

      // Text / region fallback when no GPS coordinates exist
      const dayText = `${day.theme} ${day.spots.map((s) => `${s.title} ${s.address || ''} ${s.transport || ''}`).join(' ')}`.toLowerCase();
      const areaHints = ['海雲台', '廣安', '青沙浦', '機張', '西面', '田浦', '南浦', '影島', '松島', '甘川', '白淺灘', 'centum', '東萊'];
      const matchedArea = areaHints.find((k) => spotText.includes(k) && dayText.includes(k));
      const score = (matchedArea ? 1.0 : 8.0) + loadPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestDay = day;
        bestDistKm = null;
        bestNearestName = matchedArea ? `同屬「${matchedArea}」區域` : '';
      }
    }

    simulatedCounts.set(bestDay.id, (simulatedCounts.get(bestDay.id) || 0) + 1);

    let reason = '';
    if (bestDistKm !== null && bestNearestName) {
      const shortNear = bestNearestName.length > 14 ? `${bestNearestName.slice(0, 14)}…` : bestNearestName;
      reason =
        bestDistKm <= 1.2
          ? `距「${shortNear}」僅 ${bestDistKm} km，超順路！`
          : `離「${shortNear}」最近（約 ${bestDistKm} km），放這天動線最順`;
    } else if (bestNearestName) {
      reason = `${bestNearestName}，一起逛最省交通時間`;
    } else {
      reason = `這天行程節奏最寬鬆（目前 ${bestDay.spots.length} 個點），排進來最剛好`;
    }

    return {
      spot,
      recommendedDayId: bestDay.id,
      recommendedDayLabel: bestDay.label,
      distanceKm: bestDistKm,
      reason,
      selected: true,
    };
  });
}

export function formatWishlistForAiPlanner(trip: TripPlan): string {
  const wishlist = trip.wishlist || [];
  const lines: string[] = [];
  lines.push(`請幫我把以下「想去清單」順路排進我的行程《${trip.title}》（${trip.startDate} ～ ${trip.endDate}）：`);
  lines.push('');
  wishlist.forEach((s, idx) => {
    const extra = [s.category, s.localName, s.transport, s.note].filter(Boolean).join('｜');
    lines.push(`${idx + 1}. ${s.title}${extra ? `（${extra}）` : ''}`);
  });
  lines.push('');
  lines.push('目前各天已排行程參考：');
  trip.days
    .filter((d) => !d.isBackup)
    .forEach((d) => {
      const preview = d.spots.map((s) => s.title).slice(0, 4).join(' → ');
      lines.push(
        preview
          ? `- ${d.label}（${d.spots.length} 站）：${preview}`
          : `- ${d.label}（尚未排入行程）`
      );
    });
  lines.push('');
  lines.push('請先列出建議放哪一天、原因與順路時間順序讓我確認！');
  return lines.join('\n');
}

export function computeDaySchedule(day: TripDay): ComputedSpot[] {
  let cursor = parseTimeToMins(day.startTime || '09:00');
  return day.spots.map((spot, idx) => {
    const startMins = spot.fixedTime ? parseTimeToMins(spot.fixedTime) : cursor;
    const dur = Math.max(5, Number(spot.durationMins) || 60);
    const endMins = startMins + dur;
    cursor = endMins + Math.max(0, Number(spot.travelMinsAfter) || 0);
    return {
      ...spot,
      computedStart: formatMinsToTime(startMins),
      computedEnd: formatMinsToTime(endMins),
      indexInDay: idx,
    };
  });
}

export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function calculateDayRouteKm(spots: SpotItem[]): number {
  const pts = spots.filter((s) => typeof s.lat === 'number' && typeof s.lng === 'number') as Array<
    SpotItem & { lat: number; lng: number }
  >;
  if (pts.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += haversineKm(pts[i - 1], pts[i]);
  }
  return Math.round(total * 10) / 10;
}

/**
 * Nearest-neighbor route optimizer keeping the first spot anchored as starting point.
 */
export function optimizeSpotsOrder(spots: SpotItem[]): SpotItem[] {
  if (spots.length <= 2) return [...spots];
  const withCoords = spots.filter(
    (s) => typeof s.lat === 'number' && typeof s.lng === 'number'
  );
  const withoutCoords = spots.filter(
    (s) => typeof s.lat !== 'number' || typeof s.lng !== 'number'
  );
  if (withCoords.length <= 2) return [...spots];

  const remaining = [...withCoords];
  const ordered: SpotItem[] = [remaining.shift()!];
  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineKm(
        { lat: last.lat!, lng: last.lng! },
        { lat: remaining[i].lat!, lng: remaining[i].lng! }
      );
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  return [...ordered, ...withoutCoords];
}

export function parseCoordsFromUrl(input: string): { lat: number; lng: number } | null {
  const s = (input || '').trim();
  if (!s) return null;
  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
    /[?&](?:q|ll|query|center)=(-?\d+\.\d+)(?:%2C|,)(-?\d+\.\d+)/,
    /^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/,
  ];
  for (const re of patterns) {
    const m = re.exec(s);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        return { lat: Math.round(lat * 10000) / 10000, lng: Math.round(lng * 10000) / 10000 };
      }
    }
  }
  return null;
}

export async function geocodePlaceNominatim(
  query: string
): Promise<{ lat: number; lng: number; displayName: string } | null> {
  const q = query.trim();
  if (!q) return null;
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
    if (!data?.[0]) return null;
    return {
      lat: Math.round(parseFloat(data[0].lat) * 10000) / 10000,
      lng: Math.round(parseFloat(data[0].lon) * 10000) / 10000,
      displayName: data[0].display_name,
    };
  } catch {
    return null;
  }
}

export function buildGoogleMapsSpotUrl(spot: SpotItem): string {
  if (typeof spot.lat === 'number' && typeof spot.lng === 'number') {
    const q = spot.localName ? `${spot.localName} ${spot.lat},${spot.lng}` : `${spot.lat},${spot.lng}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    spot.localName || spot.address || spot.title
  )}`;
}

export function buildAppleMapsSpotUrl(spot: SpotItem): string {
  if (typeof spot.lat === 'number' && typeof spot.lng === 'number') {
    return `https://maps.apple.com/?ll=${spot.lat},${spot.lng}&q=${encodeURIComponent(
      spot.localName || spot.title
    )}`;
  }
  return `https://maps.apple.com/?q=${encodeURIComponent(
    spot.localName || spot.address || spot.title
  )}`;
}

export function buildNaverMapSpotUrl(spot: SpotItem): string {
  const q = spot.localName || spot.address || spot.title;
  return `https://map.naver.com/p/search/${encodeURIComponent(q)}`;
}

export function buildGoogleMapsMultiStopUrl(spots: SpotItem[]): string | null {
  const pts = spots.filter((s) => typeof s.lat === 'number' && typeof s.lng === 'number');
  if (pts.length === 0) return null;
  if (pts.length === 1) return buildGoogleMapsSpotUrl(pts[0]);
  const origin = `${pts[0].lat},${pts[0].lng}`;
  const destination = `${pts[pts.length - 1].lat},${pts[pts.length - 1].lng}`;
  const waypoints = pts
    .slice(1, -1)
    .slice(0, 8)
    .map((p) => `${p.lat},${p.lng}`)
    .join('|');
  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: 'transit',
  });
  if (waypoints) params.set('waypoints', waypoints);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export interface TripBudgetBreakdown {
  currency: CurrencyCode;
  symbol: string;
  rateToTwd: number;
  spotsForeign: number;
  hotelsForeign: number;
  shoppingForeign: number;
  flightsTwd: number;
  passTwd: number;
  totalForeignOnly: number;
  totalTwd: number;
  perDayTwd: number;
  byCategory: Array<{ label: string; emoji: string; twd: number; foreign: number; color: string }>;
}

export function calculateTripBudget(trip: TripPlan): TripBudgetBreakdown {
  const rate = trip.exchangeRateToTwd || CURRENCY_META[trip.currency].defaultToTwd;
  const symbol = CURRENCY_META[trip.currency].symbol;
  let foodF = 0;
  let sightF = 0;
  let transitF = 0;
  let shopSpotsF = 0;

  for (const day of trip.days) {
    if (day.isBackup) continue;
    for (const s of day.spots) {
      const c = Number(s.cost) || 0;
      if (s.category === '美食' || s.category === '咖啡廳') foodF += c;
      else if (s.category === '購物') shopSpotsF += c;
      else if (s.category === '交通') transitF += c;
      else sightF += c;
    }
  }

  const hotelsForeign = trip.hotels.reduce((sum, h) => sum + (Number(h.cost) || 0), 0);
  const shoppingForeign = trip.shopping.reduce((sum, sh) => sum + (Number(sh.cost) || 0), 0);
  const spotsForeign = foodF + sightF + transitF + shopSpotsF;
  const flightsTwd = Number(trip.flightBudgetTwd) || 0;
  const passTwd = Number(trip.passBudgetTwd) || 0;

  const totalForeignOnly = spotsForeign + hotelsForeign + shoppingForeign;
  const totalTwd = Math.round(totalForeignOnly * rate + flightsTwd + passTwd);
  const activeDays = Math.max(1, trip.days.filter((d) => !d.isBackup).length);

  const byCategory = [
    {
      label: '機票 ＆ 交通票券',
      emoji: '✈️',
      foreign: transitF,
      twd: Math.round(flightsTwd + passTwd + transitF * rate),
      color: '#2D251E',
    },
    {
      label: '住宿飯店',
      emoji: '🏨',
      foreign: hotelsForeign,
      twd: Math.round(hotelsForeign * rate),
      color: '#C48E63',
    },
    {
      label: '美食 ＆ 咖啡廳',
      emoji: '🍽️',
      foreign: foodF,
      twd: Math.round(foodF * rate),
      color: '#F2CA62',
    },
    {
      label: '景點 ＆ 汗蒸幕',
      emoji: '♨️',
      foreign: sightF,
      twd: Math.round(sightF * rate),
      color: '#D97736',
    },
    {
      label: '購物 ＆ 伴手禮',
      emoji: '🛍️',
      foreign: shopSpotsF + shoppingForeign,
      twd: Math.round((shopSpotsF + shoppingForeign) * rate),
      color: '#C83D33',
    },
  ].filter((x) => x.twd > 0);

  return {
    currency: trip.currency,
    symbol,
    rateToTwd: rate,
    spotsForeign,
    hotelsForeign,
    shoppingForeign,
    flightsTwd,
    passTwd,
    totalForeignOnly,
    totalTwd,
    perDayTwd: Math.round(totalTwd / activeDays),
    byCategory,
  };
}

export function getDaysCountdown(startDate: string): { label: string; days: number } {
  const target = new Date(`${startDate}T00:00:00`);
  if (Number.isNaN(target.getTime())) return { label: '準備出發', days: 0 };
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((target.getTime() - today.getTime()) / 86400000);
  if (diff > 0) return { label: `✈️ 距離出發 ${diff} 天`, days: diff };
  if (diff === 0) return { label: '🎉 就是今天出發！', days: 0 };
  return { label: `🧳 旅程第 ${Math.abs(diff) + 1} 天`, days: diff };
}

export function formatLineTextItinerary(trip: TripPlan): string {
  const lines: string[] = [];
  lines.push(`✈️ ${trip.title}`);
  lines.push(`📅 ${trip.startDate} ～ ${trip.endDate}`);
  if (trip.flights.length > 0) {
    lines.push('');
    lines.push('🛫 【航班資訊】');
    for (const fl of trip.flights) {
      lines.push(`• ${fl.direction} ${fl.date}｜${fl.fromCode} ${fl.departTime} → ${fl.toCode} ${fl.arriveTime}（${fl.flightNo}）`);
    }
  }
  for (const day of trip.days) {
    lines.push('');
    lines.push(`🗓️ ${day.label}`);
    const scheduled = computeDaySchedule(day);
    for (const s of scheduled) {
      const tagStr = s.tags.length > 0 ? ` [${s.tags.join('/')}]` : '';
      lines.push(`  ${day.isBackup ? '•' : `${s.computedStart}`} ${s.title}${tagStr}`);
      if (s.note) lines.push(`     ↳ ${s.note}`);
    }
  }
  if (trip.splitMatesUrl) {
    lines.push('');
    lines.push(`💸 旅伴分帳連結：${trip.splitMatesUrl}`);
  }
  lines.push('');
  lines.push('— 由 BoboTrip 行程管家產出 🧸🍡');
  return lines.join('\n');
}

function escapeIcsText(text: string): string {
  return (text || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

export function buildIcsCalendar(trip: TripPlan): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BoboTrip//Quokka & BOBO Travel Planner//ZH',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcsText(trip.title)}`,
  ];

  for (const day of trip.days) {
    if (day.isBackup || !day.date) continue;
    const ymd = day.date.replace(/-/g, '');
    const scheduled = computeDaySchedule(day);
    for (const s of scheduled) {
      const startHm = s.computedStart.replace(':', '') + '00';
      const endHm = s.computedEnd.replace(':', '') + '00';
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${s.id}@bobotrip`);
      lines.push(`DTSTART:${ymd}T${startHm}`);
      lines.push(`DTEND:${ymd}T${endHm}`);
      lines.push(`SUMMARY:${escapeIcsText(`${s.title}${s.localName ? ` (${s.localName})` : ''}`)}`);
      if (s.address) lines.push(`LOCATION:${escapeIcsText(s.address)}`);
      const desc = [s.transport, s.note].filter(Boolean).join('\n');
      if (desc) lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
      lines.push('END:VEVENT');
    }
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export async function fetchLiveRateToTwd(currency: CurrencyCode): Promise<number | null> {
  if (currency === 'TWD') return 1;
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${currency}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { rates?: Record<string, number> };
    const twd = data?.rates?.TWD;
    if (typeof twd === 'number' && twd > 0) {
      return Math.round(twd * 10000) / 10000;
    }
    return null;
  } catch {
    return null;
  }
}

export async function compressImageToDataUrl(file: File, maxDim = 1100, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('圖片格式無法解析'));
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
