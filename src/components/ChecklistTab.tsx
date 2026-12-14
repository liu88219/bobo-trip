import React, { useMemo, useState } from 'react';
import { Check, Plus, ShoppingBag, Trash2, Briefcase } from 'lucide-react';
import { CURRENCY_META, TripPlan } from '../types/trip';

interface ChecklistTabProps {
  trip: TripPlan;
  readOnly: boolean;
  onUpdateTrip: (updater: (t: TripPlan) => TripPlan) => void;
}

const PACK_GROUPS = ['證件與SES', '行前預約', '1月保暖裝備', '3C與網路', '日常用品'];

export const ChecklistTab: React.FC<ChecklistTabProps> = ({
  trip,
  readOnly,
  onUpdateTrip,
}) => {
  const [newItemText, setNewItemText] = useState('');
  const [newItemGroup, setNewItemGroup] = useState('行前預約');

  const [shopName, setShopName] = useState('');
  const [shopPlace, setShopPlace] = useState('');
  const [shopCost, setShopCost] = useState('');

  const rate = trip.exchangeRateToTwd || CURRENCY_META[trip.currency].defaultToTwd;
  const sym = CURRENCY_META[trip.currency].symbol;

  const doneCount = trip.checklist.filter((c) => c.done).length;
  const pct = trip.checklist.length
    ? Math.round((doneCount / trip.checklist.length) * 100)
    : 0;

  const grouped = useMemo(() => {
    const map = new Map<string, typeof trip.checklist>();
    for (const item of trip.checklist) {
      const g = item.group || '日常用品';
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(item);
    }
    return Array.from(map.entries());
  }, [trip.checklist]);

  const addChecklist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemText.trim()) return;
    onUpdateTrip((t) => ({
      ...t,
      checklist: [
        ...t.checklist,
        {
          id: `ck-${Date.now().toString(36)}`,
          text: newItemText.trim(),
          group: newItemGroup,
          done: false,
        },
      ],
    }));
    setNewItemText('');
  };

  const addShopping = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopName.trim()) return;
    onUpdateTrip((t) => ({
      ...t,
      shopping: [
        ...t.shopping,
        {
          id: `sh-${Date.now().toString(36)}`,
          name: shopName.trim(),
          place: shopPlace.trim() || undefined,
          cost: shopCost.trim() ? Math.max(0, parseFloat(shopCost) || 0) : 0,
          done: false,
        },
      ],
    }));
    setShopName('');
    setShopPlace('');
    setShopCost('');
  };

  return (
    <div className="space-y-4">
      {/* Packing & Pre-trip checklist */}
      <div className="doodle-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-extrabold">
            <Briefcase className="w-4 h-4 text-[#C48E63]" />
            <span>行前打包 ＆ 預約待辦清單</span>
          </div>
          <span className="text-xs font-extrabold text-[#C48E63]">
            {doneCount} / {trip.checklist.length} ({pct}%)
          </span>
        </div>

        <div className="w-full h-2.5 rounded-full bg-[#EFECE4] overflow-hidden">
          <div
            className="h-full bg-[#F2CA62] rounded-full transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="space-y-3">
          {grouped.map(([groupName, items]) => (
            <div key={groupName} className="space-y-1.5">
              <div className="text-xs font-extrabold text-[#8A7E70] px-1">{groupName}</div>
              {items.map((item) => (
                <div
                  key={item.id}
                  className="doodle-card-soft px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() =>
                      onUpdateTrip((t) => ({
                        ...t,
                        checklist: t.checklist.map((c) =>
                          c.id === item.id ? { ...c, done: !c.done } : c
                        ),
                      }))
                    }
                    className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                  >
                    <span
                      className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 mt-0.5 border transition-colors ${
                        item.done
                          ? 'bg-[#F2CA62] border-[#E6BC52] text-[#3F2E0C]'
                          : 'bg-[#FAF8F3] border-[#DDD7C9]'
                      }`}
                    >
                      {item.done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                    <span
                      className={`text-xs font-bold leading-relaxed ${
                        item.done ? 'line-through text-[#8A7E70]' : 'text-[#2D251E]'
                      }`}
                    >
                      {item.text}
                    </span>
                  </button>
                  {!readOnly && (
                    <button
                      onClick={() =>
                        onUpdateTrip((t) => ({
                          ...t,
                          checklist: t.checklist.filter((c) => c.id !== item.id),
                        }))
                      }
                      className="p-1 text-[#A79C8E] hover:text-[#C83D33]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>

        {!readOnly && (
          <form onSubmit={addChecklist} className="pt-2 border-t border-[#EFECE4] space-y-2">
            <div className="flex gap-1.5">
              <select
                value={newItemGroup}
                onChange={(e) => setNewItemGroup(e.target.value)}
                className="input-cream py-2 text-xs w-28 shrink-0"
              >
                {PACK_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <input
                value={newItemText}
                onChange={(e) => setNewItemText(e.target.value)}
                placeholder="新增打包或預約項目…"
                className="input-cream py-2 text-xs flex-1"
              />
              <button
                type="submit"
                className="px-3.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-extrabold shrink-0 inline-flex items-center"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Shopping wishlist */}
      <div className="doodle-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-extrabold">
            <ShoppingBag className="w-4 h-4 text-[#C48E63]" />
            <span>🛍️ 必買伴手禮清單</span>
          </div>
          <span className="text-xs font-bold text-[#8A7E70]">
            已買 {trip.shopping.filter((s) => s.done).length} / {trip.shopping.length}
          </span>
        </div>

        <div className="space-y-2">
          {trip.shopping.map((item) => (
            <div
              key={item.id}
              className="doodle-card-soft p-3 flex items-center justify-between gap-2"
            >
              <button
                type="button"
                disabled={readOnly}
                onClick={() =>
                  onUpdateTrip((t) => ({
                    ...t,
                    shopping: t.shopping.map((s) =>
                      s.id === item.id ? { ...s, done: !s.done } : s
                    ),
                  }))
                }
                className="flex items-start gap-2.5 text-left flex-1 min-w-0"
              >
                <span
                  className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 mt-0.5 border ${
                    item.done
                      ? 'bg-[#2D251E] border-[#2D251E] text-[#FAF8F3]'
                      : 'bg-[#FAF8F3] border-[#DDD7C9]'
                  }`}
                >
                  {item.done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </span>
                <div className="min-w-0">
                  <div
                    className={`text-xs font-extrabold ${
                      item.done ? 'line-through text-[#8A7E70]' : 'text-[#2D251E]'
                    }`}
                  >
                    {item.name}
                  </div>
                  {(item.place || item.note) && (
                    <div className="text-xs text-[#8A7E70] mt-0.5">
                      {item.place ? `📍 ${item.place}` : ''}
                      {item.place && item.note ? ' · ' : ''}
                      {item.note || ''}
                    </div>
                  )}
                </div>
              </button>
              <div className="flex items-center gap-2 shrink-0">
                {item.cost ? (
                  <div className="text-right text-xs">
                    <div className="font-extrabold text-[#C48E63]">
                      {sym}
                      {item.cost.toLocaleString()}
                    </div>
                    <div className="text-[#8A7E70]">
                      ≈ NT${Math.round(item.cost * rate).toLocaleString()}
                    </div>
                  </div>
                ) : null}
                {!readOnly && (
                  <button
                    onClick={() =>
                      onUpdateTrip((t) => ({
                        ...t,
                        shopping: t.shopping.filter((s) => s.id !== item.id),
                      }))
                    }
                    className="p-1 text-[#A79C8E] hover:text-[#C83D33]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {!readOnly && (
          <form onSubmit={addShopping} className="pt-2 border-t border-[#EFECE4] space-y-2">
            <input
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="想買的商品（例：Olive Young 護手霜）"
              className="input-cream py-2 text-xs"
            />
            <div className="flex gap-1.5">
              <input
                value={shopPlace}
                onChange={(e) => setShopPlace(e.target.value)}
                placeholder="購買地點"
                className="input-cream py-2 text-xs flex-1"
              />
              <input
                type="number"
                min={0}
                value={shopCost}
                onChange={(e) => setShopCost(e.target.value)}
                placeholder={`金額 (${sym})`}
                className="input-cream py-2 text-xs w-28"
              />
              <button
                type="submit"
                className="px-4 rounded-2xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-extrabold shrink-0 doodle-btn"
              >
                加入
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
