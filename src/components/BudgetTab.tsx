import React, { useMemo, useState } from 'react';
import { Wallet, RefreshCw, ExternalLink, Link2, Check } from 'lucide-react';
import { CURRENCY_META, CurrencyCode, TripPlan } from '../types/trip';
import { calculateTripBudget, fetchLiveRateToTwd } from '../utils/tripUtils';

interface BudgetTabProps {
  trip: TripPlan;
  readOnly: boolean;
  onUpdateTrip: (updater: (t: TripPlan) => TripPlan) => void;
  onToast: (msg: string) => void;
}

const SPLIT_MATES_HOME = 'https://liu88219.github.io/split-mates/';
const BOBO_TALK_HOME = 'https://liu88219.github.io/bobo-travel-talk/';
const BOBO_POCKET_HOME = 'https://liu88219.github.io/bobo-pocket/';

export const BudgetTab: React.FC<BudgetTabProps> = ({
  trip,
  readOnly,
  onUpdateTrip,
  onToast,
}) => {
  const [rateLoading, setRateLoading] = useState(false);
  const [splitInput, setSplitInput] = useState(trip.splitMatesUrl || '');
  const [editingSplit, setEditingSplit] = useState(false);

  const budget = useMemo(() => calculateTripBudget(trip), [trip]);

  const handleRefreshRate = async () => {
    setRateLoading(true);
    const live = await fetchLiveRateToTwd(trip.currency);
    setRateLoading(false);
    if (live) {
      onUpdateTrip((t) => ({ ...t, exchangeRateToTwd: live }));
      onToast(`💱 已更新最新匯率：1 ${trip.currency} ≈ ${live} TWD`);
    } else {
      onToast('⚠️ 無法取得即時匯率，可手動輸入匯率');
    }
  };

  const handleSaveSplitUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = splitInput.trim();
    onUpdateTrip((t) => ({ ...t, splitMatesUrl: cleaned }));
    setEditingSplit(false);
    onToast(cleaned ? '💸 已綁定此趟旅程的 SplitMates 分帳連結！' : '已清除分帳綁定連結');
  };

  return (
    <div className="space-y-4">
      {/* Main budget summary */}
      <div className="doodle-card p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-extrabold">
            <Wallet className="w-4 h-4 text-[#C48E63]" />
            <span>整趟每人預估旅費</span>
          </div>
          <div className="flex items-center gap-1.5">
            {!readOnly && (
              <select
                value={trip.currency}
                onChange={(e) => {
                  const next = e.target.value as CurrencyCode;
                  onUpdateTrip((t) => ({
                    ...t,
                    currency: next,
                    exchangeRateToTwd: CURRENCY_META[next].defaultToTwd,
                  }));
                }}
                className="rounded-full bg-[#EFECE4] border border-[#DDD7C9] px-2.5 py-1 text-xs font-extrabold text-[#2D251E]"
              >
                {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            )}
            <button
              disabled={rateLoading || readOnly}
              onClick={handleRefreshRate}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EFECE4] border border-[#DDD7C9] text-xs font-bold text-[#5C5044]"
            >
              <RefreshCw className={`w-3 h-3 ${rateLoading ? 'animate-spin' : ''}`} />1{' '}
              {trip.currency} = {budget.rateToTwd} TWD
            </button>
          </div>
        </div>

        <div>
          <div className="text-3xl font-black text-[#2D251E] tabular-nums">
            NT$ {budget.totalTwd.toLocaleString()}
          </div>
          <div className="text-xs font-bold text-[#8A7E70] mt-0.5">
            含外幣花費 {budget.symbol}
            {budget.totalForeignOnly.toLocaleString()} ＋ 台幣預估（機票＋通行證）· 日均約 NT${' '}
            {budget.perDayTwd.toLocaleString()}
          </div>
        </div>

        {/* Editable fixed TWD costs (Flights & VBP) */}
        {!readOnly && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div className="doodle-card-soft p-2.5">
              <label className="text-xs font-bold text-[#8A7E70] block">✈️ 機票預估 (NT$)</label>
              <input
                type="number"
                min={0}
                value={trip.flightBudgetTwd ?? 0}
                onChange={(e) =>
                  onUpdateTrip((t) => ({
                    ...t,
                    flightBudgetTwd: Math.max(0, parseFloat(e.target.value) || 0),
                  }))
                }
                className="w-full bg-transparent text-sm font-extrabold text-[#2D251E] focus:outline-none mt-0.5"
              />
            </div>
            <div className="doodle-card-soft p-2.5">
              <label className="text-xs font-bold text-[#8A7E70] block">🎟️ 通行證/網卡 (NT$)</label>
              <input
                type="number"
                min={0}
                value={trip.passBudgetTwd ?? 0}
                onChange={(e) =>
                  onUpdateTrip((t) => ({
                    ...t,
                    passBudgetTwd: Math.max(0, parseFloat(e.target.value) || 0),
                  }))
                }
                className="w-full bg-transparent text-sm font-extrabold text-[#2D251E] focus:outline-none mt-0.5"
              />
            </div>
          </div>
        )}

        {/* Breakdown bars */}
        <div className="space-y-2.5 pt-1">
          {budget.byCategory.map((cat) => {
            const pct = budget.totalTwd > 0 ? Math.round((cat.twd / budget.totalTwd) * 100) : 0;
            return (
              <div key={cat.label} className="space-y-1 text-xs">
                <div className="flex justify-between font-bold">
                  <span>
                    {cat.emoji} {cat.label}
                  </span>
                  <span>
                    NT$ {cat.twd.toLocaleString()}{' '}
                    <span className="text-[#8A7E70]">({pct}%)</span>
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#EFECE4] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.max(4, pct)}%`, background: cat.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Scheme A Core: SplitMates Seamless Binding */}
      <div className="doodle-card p-4 space-y-3 border-[#E6BC52] bg-[#FAF8F3]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-[#F2CA62] flex items-center justify-center text-base">
              💸
            </span>
            <div>
              <div className="text-sm font-extrabold text-[#2D251E]">
                SplitMates 旅伴即時分帳（已整合串聯）
              </div>
              <div className="text-xs text-[#8A7E70]">
                行前預算看這裡，出國現場記帳＆結算一鍵進 SplitMates
              </div>
            </div>
          </div>
        </div>

        {trip.splitMatesUrl && !editingSplit ? (
          <div className="space-y-2">
            <a
              href={trip.splitMatesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 rounded-2xl bg-[#F2CA62] text-[#3F2E0C] text-sm font-extrabold flex items-center justify-center gap-2 doodle-btn"
            >
              <span>💸 打開這趟旅程的 SplitMates 分帳群組</span>
              <ExternalLink className="w-4 h-4" />
            </a>
            {!readOnly && (
              <div className="flex items-center justify-between text-xs text-[#8A7E70] px-1">
                <span className="truncate max-w-[230px] font-mono">{trip.splitMatesUrl}</span>
                <button
                  onClick={() => {
                    setSplitInput(trip.splitMatesUrl || '');
                    setEditingSplit(true);
                  }}
                  className="font-bold text-[#C48E63] underline shrink-0"
                >
                  更換連結
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {!readOnly && (
              <form onSubmit={handleSaveSplitUrl} className="space-y-2">
                <label className="label-cream flex items-center gap-1">
                  <Link2 className="w-3.5 h-3.5 text-[#C48E63]" />
                  貼上這趟旅程在 SplitMates 建好的群組分享連結（會跟著雲端同步給旅伴）
                </label>
                <div className="flex gap-1.5">
                  <input
                    value={splitInput}
                    onChange={(e) => setSplitInput(e.target.value)}
                    placeholder="https://liu88219.github.io/split-mates/?group=..."
                    className="input-cream py-2 text-xs flex-1"
                  />
                  <button
                    type="submit"
                    className="px-3.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-extrabold inline-flex items-center gap-1 shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" /> 綁定
                  </button>
                </div>
              </form>
            )}
            <a
              href={SPLIT_MATES_HOME}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 rounded-2xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-extrabold flex items-center justify-center gap-1.5 doodle-btn"
            >
              <span>去 SplitMates 開新分帳群組</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </div>

      {/* Bobo Travel Suite Quick Links */}
      <div className="doodle-card p-4 space-y-2.5">
        <div className="text-sm font-extrabold text-[#2D251E]">🧸 Bobo 旅遊工具箱快捷啟動</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-bold">
          <a
            href={BOBO_TALK_HOME}
            target="_blank"
            rel="noopener noreferrer"
            className="doodle-card-soft p-3 flex items-center justify-between gap-2 doodle-btn"
          >
            <div>
              <div className="text-[#2D251E] font-extrabold">🎙️ BoboTalk 韓文翻譯蒟蒻</div>
              <div className="text-[#8A7E70] font-normal mt-0.5">
                180° 面對面對講機＋拍照菜單點餐卡
              </div>
            </div>
            <ExternalLink className="w-4 h-4 text-[#C48E63] shrink-0" />
          </a>
          <a
            href={BOBO_POCKET_HOME}
            target="_blank"
            rel="noopener noreferrer"
            className="doodle-card-soft p-3 flex items-center justify-between gap-2 doodle-btn"
          >
            <div>
              <div className="text-[#2D251E] font-extrabold">🗺️ BoboPocket 口袋名單</div>
              <div className="text-[#8A7E70] font-normal mt-0.5">查看已收藏的美食與咖啡廳</div>
            </div>
            <ExternalLink className="w-4 h-4 text-[#C48E63] shrink-0" />
          </a>
        </div>
      </div>
    </div>
  );
};
