import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Navigation,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  CATEGORY_STYLE,
  CURRENCY_META,
  SpotCategory,
  SpotItem,
  TripPlan,
} from '../types/trip';
import {
  buildGoogleMapsSpotUrl,
  buildNaverMapSpotUrl,
  formatWishlistForAiPlanner,
  recommendWishlistSchedule,
  WishlistScheduleSuggestion,
} from '../utils/tripUtils';

interface WishlistPoolProps {
  trip: TripPlan;
  readOnly: boolean;
  onAddWishlistSpot: () => void;
  onEditWishlistSpot: (spot: SpotItem) => void;
  onDeleteWishlistSpot: (spotId: string) => void;
  onMoveSingleToDay: (spot: SpotItem, targetDayId: string) => void;
  onApplySuggestions: (
    assignments: Array<{ spotId: string; targetDayId: string }>,
    optimizeAfter: boolean
  ) => void;
  onToast: (msg: string) => void;
}

export const WishlistPool: React.FC<WishlistPoolProps> = ({
  trip,
  readOnly,
  onAddWishlistSpot,
  onEditWishlistSpot,
  onDeleteWishlistSpot,
  onMoveSingleToDay,
  onApplySuggestions,
  onToast,
}) => {
  const wishlist = trip.wishlist || [];
  const [catFilter, setCatFilter] = useState<'all' | SpotCategory>('all');
  const [suggestions, setSuggestions] = useState<WishlistScheduleSuggestion[] | null>(null);
  const [optimizeAfter, setOptimizeAfter] = useState(true);

  const sym = CURRENCY_META[trip.currency].symbol;
  const activeDays = useMemo(() => trip.days.filter((d) => !d.isBackup), [trip.days]);

  const filtered = useMemo(() => {
    if (catFilter === 'all') return wishlist;
    return wishlist.filter((s) => s.category === catFilter);
  }, [wishlist, catFilter]);

  const presentCats = useMemo(() => {
    const set = new Set<SpotCategory>();
    wishlist.forEach((s) => set.add(s.category));
    return Array.from(set);
  }, [wishlist]);

  const handleRunRecommend = () => {
    if (wishlist.length === 0) return;
    const recs = recommendWishlistSchedule(trip);
    setSuggestions(recs);
  };

  const handleCopyForAssistant = async () => {
    const text = formatWishlistForAiPlanner(trip);
    try {
      await navigator.clipboard.writeText(text);
      onToast('📋 已複製想去清單！直接貼到對話裡我就幫妳精排！');
    } catch {
      onToast('⚠️ 複製失敗，請手動選取');
    }
  };

  const selectedRecs = (suggestions || []).filter((s) => s.selected);

  return (
    <div className="space-y-3.5">
      {/* Header Action Card */}
      <div className="doodle-card p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[15.5px] font-bold text-[#2D251E]">
              📌 想去清單（先存起來，之後再排進哪一天）
            </h2>
            <p className="text-xs text-[#7A6E61] mt-1 leading-relaxed">
              看到想吃的餐廳、咖啡廳或景點就先丟這裡！存夠了按下方「依順路幫我推薦」，自動幫妳配對最順路的那一天。
            </p>
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={onAddWishlistSpot}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-2xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-bold shrink-0 doodle-btn"
            >
              <Plus className="w-3.5 h-3.5" /> 存地點
            </button>
          )}
        </div>

        {wishlist.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            {!readOnly && (
              <button
                type="button"
                onClick={handleRunRecommend}
                className="py-2.5 px-3.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-bold flex items-center justify-center gap-1.5 doodle-btn"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#F2CA62]" />
                ✨ 依順路幫我推薦排進哪一天
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyForAssistant}
              className="py-2.5 px-3.5 rounded-2xl bg-[#EFECE4] border border-[#DDD7C9] text-[#2D251E] text-xs font-bold flex items-center justify-center gap-1.5 doodle-btn"
            >
              <Copy className="w-3.5 h-3.5 text-[#C48E63]" />
              📋 複製清單請管家幫我精排
            </button>
          </div>
        )}

        {presentCats.length > 1 && (
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
            <button
              type="button"
              onClick={() => setCatFilter('all')}
              className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                catFilter === 'all'
                  ? 'bg-[#C48E63] text-[#FAF8F3] border-[#C48E63] font-semibold'
                  : 'bg-[#F1EEE7] text-[#6B5E51] border-[#E5DFD2]'
              }`}
            >
              全部 ({wishlist.length})
            </button>
            {presentCats.map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => setCatFilter(c)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap border ${
                  catFilter === c
                    ? 'bg-[#C48E63] text-[#FAF8F3] border-[#C48E63] font-semibold'
                    : 'bg-[#F1EEE7] text-[#6B5E51] border-[#E5DFD2]'
                }`}
              >
                {CATEGORY_STYLE[c].emoji} {c}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Smart Schedule Recommendation Preview Panel */}
      {suggestions && suggestions.length > 0 && (
        <div className="doodle-card p-4 border-[#E6BC52] bg-[#FAF6EC] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#2D251E]">
              <Wand2 className="w-4 h-4 text-[#B57B1B]" />
              <span>順路排程建議（可微調天數與勾選）</span>
            </div>
            <button
              type="button"
              onClick={() => setSuggestions(null)}
              className="text-xs font-semibold text-[#8A7E70] underline"
            >
              關閉建議
            </button>
          </div>

          <div className="space-y-2">
            {suggestions.map((sug) => {
              const cat = CATEGORY_STYLE[sug.spot.category];
              return (
                <div
                  key={sug.spot.id}
                  className={`rounded-2xl border p-3 transition-opacity space-y-1.5 ${
                    sug.selected
                      ? 'bg-[#FAF8F3] border-[#C48E63]'
                      : 'bg-[#F1EEE7] border-[#E5DFD2] opacity-60'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSuggestions((prev) =>
                          prev
                            ? prev.map((x) =>
                                x.spot.id === sug.spot.id ? { ...x, selected: !x.selected } : x
                              )
                            : prev
                        )
                      }
                      className={`w-5 h-5 mt-0.5 rounded-md flex items-center justify-center shrink-0 border ${
                        sug.selected
                          ? 'bg-[#F2CA62] border-[#E6BC52] text-[#3F2E0C]'
                          : 'bg-[#FAF8F3] border-[#DDD7C9]'
                      }`}
                    >
                      {sug.selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </button>

                    <div className="flex-1 min-w-0">
                      <div className="text-[14px] font-bold text-[#2D251E]">
                        {cat.emoji} {sug.spot.title}
                      </div>
                      <div className="text-xs text-[#8E653D] font-medium mt-0.5">
                        💡 {sug.reason}
                      </div>
                      <div className="flex items-center gap-2 mt-2">
                        <span className="text-xs text-[#7A6E61]">排入：</span>
                        <select
                          value={sug.recommendedDayId}
                          onChange={(e) => {
                            const val = e.target.value;
                            const label =
                              trip.days.find((d) => d.id === val)?.label || sug.recommendedDayLabel;
                            setSuggestions((prev) =>
                              prev
                                ? prev.map((x) =>
                                    x.spot.id === sug.spot.id
                                      ? { ...x, recommendedDayId: val, recommendedDayLabel: label }
                                      : x
                                  )
                                : prev
                            );
                          }}
                          className="rounded-xl border border-[#DDD7C9] bg-[#F1EEE7] px-2.5 py-1 text-xs font-bold text-[#2D251E]"
                        >
                          {trip.days.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-[#5C5044] px-1 cursor-pointer">
            <input
              type="checkbox"
              checked={optimizeAfter}
              onChange={(e) => setOptimizeAfter(e.target.checked)}
              className="rounded accent-[#C48E63]"
            />
            <span>排入後自動幫這幾天依座標做一次順路排序</span>
          </label>

          <button
            type="button"
            disabled={selectedRecs.length === 0}
            onClick={() => {
              onApplySuggestions(
                selectedRecs.map((r) => ({
                  spotId: r.spot.id,
                  targetDayId: r.recommendedDayId,
                })),
                optimizeAfter
              );
              setSuggestions(null);
            }}
            className="w-full py-2.5 rounded-2xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-bold doodle-btn disabled:opacity-45"
          >
            ✅ 確認把已勾選的 {selectedRecs.length} 個地點排進行程！
          </button>
        </div>
      )}

      {/* Wishlist Spot Cards */}
      {wishlist.length === 0 ? (
        <div className="doodle-card p-8 text-center space-y-3">
          <div className="text-3xl">📌🧸</div>
          <div className="text-[15px] font-bold text-[#2D251E]">想去清單目前還是空的</div>
          <p className="text-xs text-[#7A6E61] leading-relaxed max-w-xs mx-auto">
            點上方「＋ 存地點」，只要輸入店名（例：古來思魚糕、太宗台、Momos Coffee），系統就會免金鑰自動查好韓文名、座標與攻略先存進來！
          </p>
          {!readOnly && (
            <button
              type="button"
              onClick={onAddWishlistSpot}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-bold doodle-btn"
            >
              <Plus className="w-4 h-4" /> 先存第一個想去的地方
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((spot) => {
            const cat = CATEGORY_STYLE[spot.category];
            return (
              <div key={spot.id} className="doodle-card p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${cat.badgeClass}`}
                      >
                        {cat.emoji} {spot.category}
                      </span>
                      <h3 className="spot-title text-[15px] font-semibold text-[#2D251E]">
                        {spot.title}
                      </h3>
                    </div>
                    {spot.localName && (
                      <div className="text-xs text-[#7A6E61] mt-0.5">{spot.localName}</div>
                    )}
                  </div>
                  {!readOnly && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditWishlistSpot(spot)}
                        className="w-7 h-7 rounded-lg bg-[#EFECE4] flex items-center justify-center text-[#5C5044]"
                        title="編輯"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteWishlistSpot(spot.id)}
                        className="w-7 h-7 rounded-lg bg-[#EFECE4] flex items-center justify-center text-[#9A8E80] hover:text-[#C83D33]"
                        title="刪除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {(spot.transport || spot.address || spot.cost) && (
                  <div className="text-xs text-[#6B5E51]">
                    {spot.transport || spot.address}
                    {spot.cost ? ` · 預估 ${sym}${spot.cost.toLocaleString()}` : ''}
                  </div>
                )}

                {spot.note && (
                  <div className="bg-[#F1EEE7] rounded-xl px-3 py-2 text-xs text-[#4A3F35] leading-relaxed">
                    {spot.note}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#EFECE4] text-xs font-semibold">
                  {!readOnly ? (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) onMoveSingleToDay(spot, e.target.value);
                      }}
                      className="rounded-xl bg-[#F2CA62] text-[#3F2E0C] px-2.5 py-1.5 text-xs font-bold border border-[#E6BC52]"
                    >
                      <option value="" disabled>
                        排進哪一天 ▾
                      </option>
                      {activeDays.map((d) => (
                        <option key={d.id} value={d.id}>
                          移至 {d.label}
                        </option>
                      ))}
                      {trip.days
                        .filter((d) => d.isBackup)
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            移至 {d.label}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-1.5">
                    <a
                      href={buildNaverMapSpotUrl(spot)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-xl bg-[#2DB400]/15 text-[#1B6E00]"
                    >
                      Naver
                    </a>
                    <a
                      href={buildGoogleMapsSpotUrl(spot)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#2D251E] text-[#FAF8F3]"
                    >
                      <Navigation className="w-3 h-3" /> 導航
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
