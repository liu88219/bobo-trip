import { describe, expect, it } from 'vitest';
import { createBusan2027StarterTrip, createInitialState } from '../data/busanStarter';
import {
  buildIcsCalendar,
  calculateDayRouteKm,
  calculateTripBudget,
  computeDaySchedule,
  formatLineTextItinerary,
  optimizeSpotsOrder,
  parseCoordsFromUrl,
  recommendWishlistSchedule,
  reorderList,
} from './tripUtils';
import {
  isUneditedDefaultState,
  mergeTripStates,
  stripBase64ForLocalStorage,
} from '../services/cloudSync';
import {
  extractSimpleTextKeyless,
  normalizeExtractedSpots,
} from '../services/reelImporter';
import { searchCuratedBusanPlaces } from '../services/placeAutoFill';

describe('BoboTrip core utilities', () => {
  it('computes day timeline with fixedTime and auto-calculated gaps', () => {
    const trip = createBusan2027StarterTrip();
    const day1 = trip.days[0];
    const scheduled = computeDaySchedule(day1);
    expect(scheduled[0].computedStart).toBe('06:00');
    expect(scheduled[0].computedEnd).toBe('07:00');
    const ses = scheduled.find((s) => s.id === 'd1-ses');
    expect(ses?.computedStart).toBe('09:00');
    expect(ses?.computedEnd).toBe('09:20');
  });

  it('parses Google Maps coordinates accurately', () => {
    expect(
      parseCoordsFromUrl('https://www.google.com/maps/place/Hill+Spa/@35.1585,129.1753,17z')
    ).toEqual({ lat: 35.1585, lng: 129.1753 });
    expect(parseCoordsFromUrl('35.1585, 129.1753')).toEqual({ lat: 35.1585, lng: 129.1753 });
    expect(parseCoordsFromUrl('not-a-coord')).toBeNull();
  });

  it('calculates Busan route distance and optimizes nearest-neighbor order', () => {
    const trip = createBusan2027StarterTrip();
    const day3 = trip.days[2];
    const km = calculateDayRouteKm(day3.spots);
    expect(km).toBeGreaterThan(2);

    const scrambled = [day3.spots[0], day3.spots[3], day3.spots[1], day3.spots[2]];
    const optimized = optimizeSpotsOrder(scrambled);
    expect(optimized[0].id).toBe(day3.spots[0].id);
    expect(calculateDayRouteKm(optimized)).toBeLessThanOrEqual(calculateDayRouteKm(scrambled));
  });

  it('calculates multi-currency budget in TWD', () => {
    const trip = createBusan2027StarterTrip();
    const budget = calculateTripBudget(trip);
    expect(budget.currency).toBe('KRW');
    expect(budget.totalTwd).toBeGreaterThan(15000);
    expect(budget.byCategory.length).toBeGreaterThanOrEqual(4);
  });

  it('exports valid LINE text and RFC5545 ICS calendar', () => {
    const trip = createBusan2027StarterTrip();
    const text = formatLineTextItinerary(trip);
    expect(text).toContain('釜山冬季 5 天 4 夜');
    expect(text).toContain('Hill Spa');
    expect(text).toContain('SES');

    const ics = buildIcsCalendar(trip);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART:20270113T060000');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('prevents unedited default state from overwriting edited remote state & enforces tombstones', () => {
    const freshLocal = createInitialState();
    expect(isUneditedDefaultState(freshLocal)).toBe(true);

    const editedRemote = createInitialState();
    editedRemote.updatedAt = 999999;
    editedRemote.trips[0].updatedAt = 999999;
    editedRemote.trips[0].title = 'Mona 修改後的釜山行程';

    const merged = mergeTripStates(freshLocal, editedRemote);
    expect(merged.trips[0].title).toBe('Mona 修改後的釜山行程');

    editedRemote.trips[0].vouchers[0].photoUrl = 'data:image/jpeg;base64,AAAA';
    const slim = stripBase64ForLocalStorage(editedRemote);
    expect(slim.trips[0].vouchers[0].photoUrl).toBe(`idbphoto:${editedRemote.trips[0].vouchers[0].id}`);
  });

  it('reorders timeline items accurately via drag-and-drop helper', () => {
    const arr = ['a', 'b', 'c', 'd'];
    expect(reorderList(arr, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(reorderList(arr, 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(reorderList(arr, 2, 2)).toEqual(['a', 'b', 'c', 'd']);
    expect(reorderList(arr, -1, 2)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('normalizes AI-extracted Reel spots and parses keyless text lists safely', () => {
    const spots = normalizeExtractedSpots(
      [
        {
          title: '尾浦家醬蟹',
          localName: '미포집',
          category: '美食',
          durationMins: 75,
          cost: 28000,
          tags: ['必去', 'INVALID_TAG'],
          note: '海雲台必吃醬蟹',
        },
        {
          title: '未知分類測試',
          category: '不存在分類',
        },
      ],
      'day-backup',
      'https://www.instagram.com/reel/abc/'
    );
    expect(spots).toHaveLength(2);
    expect(spots[0].tags).toEqual(['必去']);
    expect(spots[0].targetDayId).toBe('day-backup');
    expect(spots[1].category).toBe('景點');

    const keyless = extractSimpleTextKeyless(
      '1. 水邊最高豬肉湯飯：必點豬頸肉\n2. 田浦洞奶油咖啡廳\n#釜山美食',
      'day-backup'
    );
    expect(keyless.spots).toHaveLength(2);
    expect(keyless.spots[0].category).toBe('美食');
    expect(keyless.spots[1].category).toBe('咖啡廳');
  });

  it('finds curated Busan places instantly with Korean name and GPS coordinates', () => {
    const hits = searchCuratedBusanPlaces('魚糕');
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0].title).toContain('古來思魚糕');
    expect(hits[0].localName).toBe('고래사어묵 해운대점');
    expect(hits[0].lat).toBeGreaterThan(35);

    const cafeHits = searchCuratedBusanPlaces('momos');
    expect(cafeHits[0].category).toBe('咖啡廳');
  });

  it('recommends geographically closest days for wishlist spots', () => {
    const trip = createBusan2027StarterTrip();
    trip.wishlist = [
      {
        id: 'w-coralani',
        title: 'Coralani 機張海景咖啡',
        category: '咖啡廳',
        durationMins: 75,
        travelMinsAfter: 15,
        lat: 35.1846,
        lng: 129.2059,
        tags: [],
      },
      {
        id: 'w-having',
        title: 'Having Moment 白淺灘咖啡',
        category: '咖啡廳',
        durationMins: 60,
        travelMinsAfter: 15,
        lat: 35.0802,
        lng: 129.0432,
        tags: [],
      },
    ];
    const recs = recommendWishlistSchedule(trip);
    expect(recs).toHaveLength(2);
    // Coralani is right next to Haedong Yonggungsa / Skyline Luge on Day 2
    expect(recs[0].recommendedDayId).toBe('day-2');
    // Having Moment is right next to Huinnyeoul Culture Village on Day 3
    expect(recs[1].recommendedDayId).toBe('day-3');
  });
});
