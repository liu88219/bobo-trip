import React, { useMemo, useState } from 'react';
import { ChevronRight, ExternalLink, Navigation, X } from 'lucide-react';
import {
  CATEGORY_STYLE,
  ComputedSpot,
  CURRENCY_META,
  TripPlan,
} from '../types/trip';
import {
  buildAppleMapsSpotUrl,
  buildGoogleMapsSpotUrl,
  buildNaverMapSpotUrl,
  computeDaySchedule,
} from '../utils/tripUtils';

interface AgendaDrawerViewProps {
  trip: TripPlan;
  activeDayId: string;
  onSelectDay: (id: string) => void;
}

/**
 * Style ③ Ultra-Compact Companion Agenda + Slide-Up Big-Text Detail Drawer
 * Used when companions open the ?ro=1&v=3 read-only share link (or in-app preview).
 */
export const AgendaDrawerView: React.FC<AgendaDrawerViewProps> = ({
  trip,
  activeDayId,
  onSelectDay,
}) => {
  const [selectedSpot, setSelectedSpot] = useState<ComputedSpot | null>(null);

  const activeDay = useMemo(
    () => trip.days.find((d) => d.id === activeDayId) || trip.days[0],
    [trip.days, activeDayId]
  );

  const scheduled = useMemo(
    () => (activeDay ? computeDaySchedule(activeDay) : []),
    [activeDay]
  );

  const sym = CURRENCY_META[trip.currency].symbol;
  const rate = trip.exchangeRateToTwd || CURRENCY_META[trip.currency].defaultToTwd;

  return (
    <div className="space-y-3.5">
      {/* Day pills */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {trip.days.map((d) => (
          <button
            key={d.id}
            onClick={() => onSelectDay(d.id)}
            className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap border transition-colors ${
              d.id === activeDay?.id
                ? 'bg-[#2D251E] text-[#FAF8F3] border-[#2D251E]'
                : 'bg-[#FAF8F3] text-[#5C5044] border-[#DDD7C9]'
            }`}
          >
            {d.label}
          </button>
        ))}
      </div>

      {/* Clean Day Label Header */}
      {activeDay && (
        <div className="px-1 flex items-center justify-between gap-2">
          <div className="text-[15px] font-bold text-[#2D251E]">{activeDay.label}</div>
          <span className="text-xs font-semibold text-[#8A7E70] shrink-0">
            共 {scheduled.length} 站 · 點擊看詳情
          </span>
        </div>
      )}

      {/* Compact Single-Card Agenda List */}
      <div className="bg-[#FAF8F3] border border-[#DDD7C9] rounded-2xl divide-y divide-[#EDE8DC] overflow-hidden shadow-sm">
        {scheduled.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#8A7E70]">這一天尚未安排行程</div>
        ) : (
          scheduled.map((spot) => {
            const cat = CATEGORY_STYLE[spot.category];
            return (
              <button
                key={spot.id}
                type="button"
                onClick={() => setSelectedSpot(spot)}
                className="w-full text-left px-4 py-3.5 flex items-center gap-3 hover:bg-[#F5F1E8] active:bg-[#EFECE4] transition-colors"
              >
                <span className="spot-time text-[14px] font-bold tabular-nums text-[#9A7148] w-12 shrink-0">
                  {activeDay?.isBackup ? '備案' : spot.computedStart}
                </span>
                <span className="text-lg shrink-0">{cat.emoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="spot-title text-[15px] font-semibold text-[#2D251E] truncate">
                    {spot.title}
                  </div>
                  <div className="spot-sub text-xs text-[#7A6E61] truncate mt-0.5">
                    {spot.transport || spot.localName || spot.category}
                  </div>
                </div>
                <div className="flex items-center gap-0.5 text-xs font-medium text-[#9A8E80] shrink-0">
                  <span>{spot.durationMins}分</span>
                  <ChevronRight className="w-4 h-4" />
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Slide-Up Big-Text Detail Drawer */}
      {selectedSpot && (
        <div
          onClick={() => setSelectedSpot(null)}
          className="fixed inset-0 z-50 bg-[#2D251E]/45 backdrop-blur-[2px] flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sheet-enter w-full max-w-lg bg-[#FAF8F3] rounded-t-[1.75rem] border-t border-[#DDD7C9] p-5 space-y-3.5 shadow-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {!activeDay?.isBackup && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F5F0E4] text-[#8E653D] text-xs font-bold tabular-nums">
                      {selectedSpot.computedStart} – {selectedSpot.computedEnd} ·{' '}
                      {selectedSpot.durationMins} 分
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold ${CATEGORY_STYLE[selectedSpot.category].badgeClass}`}
                  >
                    {CATEGORY_STYLE[selectedSpot.category].emoji} {selectedSpot.category}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-[#2D251E] mt-2 leading-snug">
                  {selectedSpot.title}
                </h3>
                {selectedSpot.localName && (
                  <div className="text-xs font-medium text-[#7A6E61] mt-0.5">
                    {selectedSpot.localName}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedSpot(null)}
                className="w-8 h-8 rounded-full bg-[#EFECE4] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedSpot.note && (
              <div className="bg-[#F1EEE7] rounded-2xl p-3.5 text-sm leading-[1.7] text-[#3E352D]">
                {selectedSpot.note}
              </div>
            )}

            <div className="text-xs text-[#6B5E51] space-y-1">
              {selectedSpot.transport && <div>🚇 交通：{selectedSpot.transport}</div>}
              {selectedSpot.address && <div>📍 地址：{selectedSpot.address}</div>}
              {selectedSpot.cost ? (
                <div>
                  💰 預估：{sym}
                  {selectedSpot.cost.toLocaleString()}（約 NT$
                  {Math.round(selectedSpot.cost * rate).toLocaleString()}）
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-xs font-bold">
              <a
                href={buildNaverMapSpotUrl(selectedSpot)}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 rounded-xl bg-[#2DB400]/15 text-[#1B6E00] text-center doodle-btn"
              >
                Naver Map
              </a>
              <a
                href={buildGoogleMapsSpotUrl(selectedSpot)}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 rounded-xl bg-[#2D251E] text-[#FAF8F3] flex items-center justify-center gap-1 doodle-btn"
              >
                <Navigation className="w-3.5 h-3.5" /> Google
              </a>
              <a
                href={buildAppleMapsSpotUrl(selectedSpot)}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 rounded-xl bg-[#EFECE4] border border-[#DDD7C9] text-[#2D251E] text-center doodle-btn"
              >
                Apple 地圖
              </a>
            </div>

            {selectedSpot.link && (
              <a
                href={selectedSpot.link}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2 rounded-xl bg-[#EFECE4] text-xs font-bold text-[#5C5044] flex items-center justify-center gap-1"
              >
                開啟參考連結 <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
