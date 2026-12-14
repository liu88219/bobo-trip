import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Sparkles, Navigation, MapPin, Compass } from 'lucide-react';
import { CATEGORY_STYLE, ComputedSpot, TripDay } from '../types/trip';
import {
  buildAppleMapsSpotUrl,
  buildGoogleMapsMultiStopUrl,
  buildGoogleMapsSpotUrl,
  buildNaverMapSpotUrl,
  calculateDayRouteKm,
  computeDaySchedule,
  haversineKm,
} from '../utils/tripUtils';

interface TripMapViewProps {
  days: TripDay[];
  activeDayId: string;
  onSelectDay: (id: string) => void;
  onOptimizeDay: (dayId: string) => void;
  readOnly: boolean;
}

export const TripMapView: React.FC<TripMapViewProps> = ({
  days,
  activeDayId,
  onSelectDay,
  onOptimizeDay,
  readOnly,
}) => {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const [selectedSpotId, setSelectedSpotId] = useState<string | null>(null);

  const activeDay = useMemo(
    () => days.find((d) => d.id === activeDayId) || days[0],
    [days, activeDayId]
  );

  const scheduled = useMemo(
    () => (activeDay ? computeDaySchedule(activeDay) : []),
    [activeDay]
  );

  const mappedSpots = useMemo(
    () =>
      scheduled.filter(
        (s): s is ComputedSpot & { lat: number; lng: number } =>
          typeof s.lat === 'number' && typeof s.lng === 'number'
      ),
    [scheduled]
  );

  const totalKm = useMemo(
    () => calculateDayRouteKm(activeDay?.spots || []),
    [activeDay]
  );

  const selectedSpot = useMemo(() => {
    if (!mappedSpots.length) return null;
    return mappedSpots.find((s) => s.id === selectedSpotId) || mappedSpots[0];
  }, [mappedSpots, selectedSpotId]);

  const multiRouteUrl = useMemo(
    () => buildGoogleMapsMultiStopUrl(activeDay?.spots || []),
    [activeDay]
  );

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const map = L.map(mapElRef.current, {
      zoomControl: true,
      scrollWheelZoom: true,
    }).setView([35.158, 129.08], 12);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18,
    }).addTo(map);

    mapRef.current = map;
    layerGroupRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();

    if (mappedSpots.length === 0) return;

    const coords: [number, number][] = mappedSpots.map((s) => [s.lat, s.lng]);

    if (coords.length >= 2) {
      L.polyline(coords, {
        color: '#C48E63',
        weight: 3.5,
        dashArray: '8 7',
        opacity: 0.9,
      }).addTo(group);
    }

    mappedSpots.forEach((spot, i) => {
      const isSelected = selectedSpot?.id === spot.id;
      const bg = isSelected ? '#C83D33' : i === 0 ? '#2D251E' : '#F2CA62';
      const fg = isSelected || i === 0 ? '#FAF8F3' : '#2D251E';
      const size = isSelected ? 34 : 28;
      const icon = L.divIcon({
        className: 'bobo-pin-marker',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `<div style="width:${size}px;height:${size}px;border-radius:999px;background:${bg};color:${fg};border:2.5px solid #FAF8F3;box-shadow:0 4px 10px rgba(45,37,30,0.28);display:flex;align-items:center;justify-content:center;font-weight:900;font-size:13px;">${i + 1}</div>`,
      });

      const marker = L.marker([spot.lat, spot.lng], { icon }).addTo(group);
      marker.on('click', () => setSelectedSpotId(spot.id));
    });

    if (coords.length === 1) {
      map.setView(coords[0], 14);
    } else {
      map.fitBounds(L.latLngBounds(coords), { padding: [36, 36], maxZoom: 15 });
    }
  }, [mappedSpots, selectedSpot?.id]);

  // Reset selected pin when switching day
  useEffect(() => {
    setSelectedSpotId(null);
  }, [activeDayId]);

  const prevDistKm = useMemo(() => {
    if (!selectedSpot) return null;
    const idx = mappedSpots.findIndex((s) => s.id === selectedSpot.id);
    if (idx <= 0) return null;
    const prev = mappedSpots[idx - 1];
    return Math.round(haversineKm(prev, selectedSpot) * 10) / 10;
  }, [mappedSpots, selectedSpot]);

  return (
    <div className="space-y-3">
      {/* Day selector pills */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {days.map((d) => (
          <button
            key={d.id}
            onClick={() => onSelectDay(d.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap border transition-colors ${
              d.id === activeDay?.id
                ? 'bg-[#2D251E] text-[#FAF8F3] border-[#2D251E]'
                : 'bg-[#FAF8F3] text-[#5C5044] border-[#DDD7C9]'
            }`}
          >
            {d.label}
          </button>
        ))}
      </div>

      {/* Map card */}
      <div className="doodle-card p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-[#2D251E] flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-[#C48E63]" />
            <span>
              {activeDay?.label} · 共 {mappedSpots.length} 座標點 · 直線總距 {totalKm} km
            </span>
          </div>
          {!readOnly && mappedSpots.length >= 3 && (
            <button
              onClick={() => activeDay && onOptimizeDay(activeDay.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F2CA62] text-[#3F2E0C] text-xs font-extrabold doodle-btn"
            >
              <Sparkles className="w-3.5 h-3.5" />
              一鍵順路重排
            </button>
          )}
        </div>

        <div className="bobo-cream-map rounded-2xl overflow-hidden border border-[#DDD7C9] h-[300px] sm:h-[360px] relative z-0">
          <div ref={mapElRef} className="w-full h-full" />
        </div>

        {/* Numbered quick-jump strip */}
        {mappedSpots.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
            {mappedSpots.map((s, idx) => {
              const active = selectedSpot?.id === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setSelectedSpotId(s.id);
                    mapRef.current?.panTo([s.lat, s.lng], { animate: true });
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap border ${
                    active
                      ? 'bg-[#C83D33] text-[#FAF8F3] border-[#C83D33]'
                      : 'bg-[#EFECE4] text-[#2D251E] border-[#DDD7C9]'
                  }`}
                >
                  <span className="font-black">#{idx + 1}</span>
                  <span className="max-w-[130px] truncate">{s.title}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Highlighted spot card */}
        {selectedSpot ? (
          <div className="doodle-card-soft p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {!activeDay?.isBackup && (
                    <span className="text-xs font-black text-[#C48E63]">
                      {selectedSpot.computedStart}–{selectedSpot.computedEnd}
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-bold ${CATEGORY_STYLE[selectedSpot.category].badgeClass}`}
                  >
                    {CATEGORY_STYLE[selectedSpot.category].emoji} {selectedSpot.category}
                  </span>
                  {prevDistKm !== null && (
                    <span className="text-xs font-bold text-[#8A7E70]">
                      距前一點約 {prevDistKm} km
                    </span>
                  )}
                </div>
                <div className="text-sm font-extrabold text-[#2D251E] mt-1">
                  {selectedSpot.title}
                </div>
                {selectedSpot.localName && (
                  <div className="text-xs font-semibold text-[#5C5044]">
                    {selectedSpot.localName}
                  </div>
                )}
              </div>
            </div>
            {selectedSpot.address && (
              <div className="text-xs text-[#5C5044] flex items-start gap-1">
                <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#C48E63]" />
                <span>{selectedSpot.address}</span>
              </div>
            )}
            {selectedSpot.note && (
              <div className="text-xs text-[#8A7E70]">📝 {selectedSpot.note}</div>
            )}
            <div className="grid grid-cols-3 gap-1.5 pt-1 text-xs font-extrabold">
              <a
                href={buildNaverMapSpotUrl(selectedSpot)}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 rounded-xl bg-[#2DB400]/15 text-[#1B6E00] border border-[#2DB400]/30 text-center doodle-btn"
              >
                Naver Map
              </a>
              <a
                href={buildGoogleMapsSpotUrl(selectedSpot)}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 rounded-xl bg-[#2D251E] text-[#FAF8F3] text-center doodle-btn"
              >
                Google Maps
              </a>
              <a
                href={buildAppleMapsSpotUrl(selectedSpot)}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2 rounded-xl bg-[#FAF8F3] border border-[#DDD7C9] text-[#2D251E] text-center doodle-btn"
              >
                Apple 地圖
              </a>
            </div>
          </div>
        ) : (
          <div className="doodle-card-soft p-4 text-center text-xs text-[#8A7E70]">
            這一天還沒有填寫座標的景點，點行程卡片編輯並輸入地址或 Google Maps 連結即可顯示！
          </div>
        )}

        {multiRouteUrl && (
          <a
            href={multiRouteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2.5 rounded-2xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-extrabold flex items-center justify-center gap-1.5 doodle-btn"
          >
            <Navigation className="w-4 h-4" />
            一鍵在 Google Maps 開啟「{activeDay?.label}」多點路線
          </a>
        )}
      </div>
    </div>
  );
};
