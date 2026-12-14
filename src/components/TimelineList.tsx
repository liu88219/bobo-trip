import React, { useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  GripVertical,
  Navigation,
  Trash2,
} from 'lucide-react';
import {
  CATEGORY_STYLE,
  ComputedSpot,
  CURRENCY_META,
  CurrencyCode,
  SpotItem,
  SpotTag,
} from '../types/trip';
import { buildGoogleMapsSpotUrl, buildNaverMapSpotUrl } from '../utils/tripUtils';

interface TimelineListProps {
  spots: ComputedSpot[];
  isBackupDay: boolean;
  canDrag: boolean;
  readOnly: boolean;
  currency: CurrencyCode;
  exchangeRateToTwd: number;
  expandedIds: Record<string, boolean>;
  onToggleExpand: (spotId: string) => void;
  onToggleDone: (spotId: string) => void;
  onEditSpot: (spot: SpotItem) => void;
  onDeleteSpot: (spotId: string) => void;
  onMoveSpot: (fromIndex: number, toIndex: number) => void;
}

interface DragSnapshot {
  fromIndex: number;
  startY: number;
  dragHeight: number;
  origMidY: number;
  rowMids: number[];
}

function getPrimaryBadge(tags: SpotTag[]): { label: string; cls: string } | null {
  if (tags.includes('SES'))
    return { label: 'SES', cls: 'bg-[#1E3158]/10 text-[#1E3158]' };
  if (tags.includes('VBP免費'))
    return { label: 'VBP免費', cls: 'bg-[#2DB400]/12 text-[#1B6E00]' };
  if (tags.includes('需預約'))
    return { label: '需預約', cls: 'bg-[#C83D33]/12 text-[#A82C23]' };
  if (tags.includes('雨備'))
    return { label: '雨備', cls: 'bg-[#EFECE4] text-[#5C5044]' };
  return null;
}

export const TimelineList: React.FC<TimelineListProps> = ({
  spots,
  isBackupDay,
  canDrag,
  readOnly,
  currency,
  exchangeRateToTwd,
  expandedIds,
  onToggleExpand,
  onToggleDone,
  onEditSpot,
  onDeleteSpot,
  onMoveSpot,
}) => {
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const dragSnapRef = useRef<DragSnapshot | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [dragState, setDragState] = useState<{
    fromIndex: number;
    overIndex: number;
    deltaY: number;
    dragHeight: number;
  } | null>(null);

  const sym = CURRENCY_META[currency].symbol;
  const rate = exchangeRateToTwd || CURRENCY_META[currency].defaultToTwd;

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>, idx: number) => {
    if (!canDrag || readOnly) return;
    e.preventDefault();
    e.stopPropagation();
    setConfirmDeleteId(null);

    const rowMids: number[] = [];
    let dragHeight = 84;
    let origMidY = e.clientY;

    spots.forEach((s, i) => {
      const el = rowRefs.current.get(s.id);
      if (el) {
        const rect = el.getBoundingClientRect();
        rowMids.push(rect.top + rect.height / 2);
        if (i === idx) {
          dragHeight = rect.height + 12;
          origMidY = rect.top + rect.height / 2;
        }
      } else {
        rowMids.push(0);
      }
    });

    dragSnapRef.current = {
      fromIndex: idx,
      startY: e.clientY,
      dragHeight,
      origMidY,
      rowMids,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(12);
      } catch {
        // Ignore
      }
    }

    setDragState({
      fromIndex: idx,
      overIndex: idx,
      deltaY: 0,
      dragHeight,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const snap = dragSnapRef.current;
    if (!snap) return;
    e.preventDefault();

    const deltaY = e.clientY - snap.startY;
    const currentCenterY = snap.origMidY + deltaY;

    let overIndex = snap.fromIndex;
    for (let i = 0; i < snap.rowMids.length; i++) {
      if (i === snap.fromIndex) continue;
      if (i < snap.fromIndex && currentCenterY < snap.rowMids[i]) {
        overIndex = Math.min(overIndex, i);
      } else if (i > snap.fromIndex && currentCenterY > snap.rowMids[i]) {
        overIndex = Math.max(overIndex, i);
      }
    }

    setDragState({
      fromIndex: snap.fromIndex,
      overIndex,
      deltaY,
      dragHeight: snap.dragHeight,
    });
  };

  const finishDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const snap = dragSnapRef.current;
    if (!snap) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    const finalOver = dragState?.overIndex ?? snap.fromIndex;
    const finalFrom = snap.fromIndex;
    dragSnapRef.current = null;
    setDragState(null);

    if (finalFrom !== finalOver) {
      onMoveSpot(finalFrom, finalOver);
    }
  };

  if (spots.length === 0) {
    return (
      <div className="doodle-card p-8 text-center space-y-2">
        <div className="text-2xl">🧸🍡</div>
        <div className="text-[15px] font-semibold text-[#2D251E]">
          這一天還沒有符合條件的行程點
        </div>
        <div className="text-xs text-[#7A6E61]">
          點上方「＋ 新增」加入想去的美食、咖啡廳或景點！
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {spots.map((spot, idx) => {
        const cat = CATEGORY_STYLE[spot.category];
        const isExpanded = !!expandedIds[spot.id];
        const isConfirmingDel = confirmDeleteId === spot.id;
        const primaryBadge = getPrimaryBadge(spot.tags);

        const isDragging = dragState?.fromIndex === idx;
        let shiftY = 0;
        if (dragState && !isDragging) {
          if (dragState.fromIndex < dragState.overIndex) {
            if (idx > dragState.fromIndex && idx <= dragState.overIndex) {
              shiftY = -dragState.dragHeight;
            }
          } else if (dragState.fromIndex > dragState.overIndex) {
            if (idx >= dragState.overIndex && idx < dragState.fromIndex) {
              shiftY = dragState.dragHeight;
            }
          }
        }

        const rowTransform = isDragging
          ? `translate3d(0, ${dragState.deltaY}px, 0) scale(1.018)`
          : shiftY !== 0
            ? `translate3d(0, ${shiftY}px, 0)`
            : 'translate3d(0, 0, 0)';

        return (
          <div
            key={spot.id}
            ref={(el) => {
              if (el) rowRefs.current.set(spot.id, el);
              else rowRefs.current.delete(spot.id);
            }}
            style={{
              transform: rowTransform,
              transition: isDragging
                ? 'box-shadow 150ms ease'
                : 'transform 190ms cubic-bezier(0.2, 0, 0, 1)',
              zIndex: isDragging ? 30 : 1,
              position: 'relative',
            }}
            className="flex gap-2.5 sm:gap-3 items-stretch"
          >
            {/* Left Vertical Timeline Rail */}
            {!isBackupDay && (
              <div className="w-[52px] shrink-0 flex flex-col items-center pt-3 select-none">
                <span className="spot-time text-[13.5px] font-bold tabular-nums text-[#2D251E] leading-none">
                  {spot.computedStart}
                </span>
                <span
                  className="w-2.5 h-2.5 rounded-full my-2 shrink-0 ring-2 ring-[#ECE8DF]"
                  style={{
                    backgroundColor: spot.done ? '#2DB400' : cat.pinColor,
                  }}
                />
                {idx < spots.length - 1 && (
                  <div className="flex-1 flex flex-col items-center min-h-[18px]">
                    <span className="w-[1.5px] flex-1 bg-[#D6CFC0] rounded-full" />
                    {spot.travelMinsAfter > 0 && (
                      <span className="text-[10.5px] font-medium text-[#8A7E70] py-0.5 tabular-nums">
                        {spot.travelMinsAfter}分
                      </span>
                    )}
                    <span className="w-[1.5px] flex-1 bg-[#D6CFC0] rounded-full" />
                  </div>
                )}
              </div>
            )}

            {/* Right Clean Cream Card */}
            <div
              className={`flex-1 min-w-0 bg-[#FAF8F3] rounded-2xl border transition-all ${
                isDragging
                  ? 'border-[#C48E63] ring-2 ring-[#C48E63]/35 shadow-2xl'
                  : isConfirmingDel
                    ? 'border-[#C83D33]/70 ring-1 ring-[#C83D33]/25'
                    : isExpanded
                      ? 'border-[#C48E63]/80 shadow-md'
                      : 'border-[#DDD7C9] shadow-[0_4px_14px_-8px_rgba(45,37,30,0.12)]'
              } ${spot.done && !isExpanded ? 'opacity-70' : ''}`}
            >
              {/* Compact Header Row */}
              <div className="flex items-start gap-1.5 px-3 py-3 sm:px-4 sm:py-3.5">
                {canDrag && !readOnly && (
                  <button
                    type="button"
                    onPointerDown={(e) => handlePointerDown(e, idx)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={finishDrag}
                    onPointerCancel={finishDrag}
                    className="drag-handle w-7 h-8 -ml-1 mt-0.5 rounded-lg flex items-center justify-center text-[#B2A799] hover:text-[#5C5044] hover:bg-[#EFECE4] cursor-grab active:cursor-grabbing shrink-0"
                    title="按住上下拖曳調整順序"
                    aria-label="按住上下拖曳調整順序"
                  >
                    <GripVertical className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteId(null);
                    onToggleExpand(spot.id);
                  }}
                  className="flex-1 min-w-0 text-left space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3
                      className={`spot-title text-[15.5px] font-semibold tracking-wide leading-snug text-[#2D251E] ${
                        spot.done ? 'line-through text-[#8A7E70]' : ''
                      }`}
                    >
                      {spot.title}
                    </h3>
                    {primaryBadge && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 mt-0.5 ${primaryBadge.cls}`}
                      >
                        {primaryBadge.label}
                      </span>
                    )}
                  </div>

                  {/* Single calm subtitle line */}
                  <div className="spot-sub text-[13px] text-[#7A6E61] leading-snug truncate">
                    <span>
                      {cat.emoji} {spot.transport || spot.localName || spot.category}
                    </span>
                    <span className="mx-1.5 text-[#C5BCB0]">·</span>
                    <span>{spot.durationMins} 分</span>
                    {spot.cost ? (
                      <>
                        <span className="mx-1.5 text-[#C5BCB0]">·</span>
                        <span>
                          {sym}
                          {spot.cost.toLocaleString()}
                        </span>
                      </>
                    ) : null}
                  </div>
                </button>

                {/* Direct quick delete + expand chevron right on the card */}
                <div className="flex items-center gap-0.5 shrink-0 pt-0.5">
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteId((prev) => (prev === spot.id ? null : spot.id));
                      }}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                        isConfirmingDel
                          ? 'bg-[#C83D33]/15 text-[#C83D33]'
                          : 'text-[#B2A799] hover:text-[#C83D33] hover:bg-[#C83D33]/10'
                      }`}
                      title="刪除此行程"
                      aria-label="刪除此行程"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteId(null);
                      onToggleExpand(spot.id);
                    }}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9A8E80] hover:bg-[#EFECE4]"
                    aria-label={isExpanded ? '收合' : '展開'}
                  >
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Inline 1-tap safe delete confirmation bar */}
              {isConfirmingDel && !readOnly && (
                <div className="px-4 py-2.5 bg-[#C83D33]/8 border-t border-[#C83D33]/20 flex items-center justify-between gap-2 rounded-b-2xl text-xs">
                  <span className="font-semibold text-[#9B2921]">
                    確定刪除「{spot.title.slice(0, 14)}
                    {spot.title.length > 14 ? '…' : ''}」？
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2.5 py-1 rounded-lg bg-[#FAF8F3] border border-[#DDD7C9] text-[#5C5044] font-semibold"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        onDeleteSpot(spot.id);
                      }}
                      className="px-3 py-1 rounded-lg bg-[#C83D33] text-white font-bold"
                    >
                      確定刪除
                    </button>
                  </div>
                </div>
              )}

              {/* Expanded Details */}
              {isExpanded && !isConfirmingDel && (
                <div className="px-4 pb-3.5 pt-2.5 border-t border-[#EFECE4] space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#6B5E51]">
                    {!isBackupDay && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F5F0E4] text-[#8E653D] font-semibold tabular-nums">
                        {spot.computedStart} – {spot.computedEnd}
                        {spot.fixedTime ? '（固定時間）' : ''}
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-full font-semibold ${cat.badgeClass}`}>
                      {cat.emoji} {spot.category}
                    </span>
                    {spot.localName && (
                      <span className="text-xs font-medium text-[#7A6E61]">{spot.localName}</span>
                    )}
                  </div>

                  {spot.note && (
                    <div className="spot-note bg-[#F1EEE7] rounded-xl px-3.5 py-2.5 text-[13.5px] leading-[1.7] text-[#463C32]">
                      {spot.note}
                    </div>
                  )}

                  <div className="text-[12.5px] text-[#6B5E51] space-y-1">
                    {spot.transport && <div>🚇 交通：{spot.transport}</div>}
                    {spot.cost ? (
                      <div>
                        💰 預估：{sym}
                        {spot.cost.toLocaleString()}（約 NT$
                        {Math.round(spot.cost * rate).toLocaleString()}）
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#EFECE4] text-xs font-semibold">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => onToggleDone(spot.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl ${
                          spot.done
                            ? 'bg-[#F2CA62] text-[#3F2E0C]'
                            : 'bg-[#EFECE4] text-[#5C5044]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {spot.done ? '已打卡' : '打卡'}
                      </button>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => onEditSpot(spot)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#EFECE4] text-[#5C5044]"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> 編輯
                        </button>
                      )}
                      {canDrag && !readOnly && (
                        <div className="inline-flex items-center gap-0.5 ml-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMoveSpot(idx, idx - 1)}
                            className="w-7 h-7 rounded-lg bg-[#EFECE4] text-[#5C5044] disabled:opacity-35 flex items-center justify-center"
                            title="上移"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === spots.length - 1}
                            onClick={() => onMoveSpot(idx, idx + 1)}
                            className="w-7 h-7 rounded-lg bg-[#EFECE4] text-[#5C5044] disabled:opacity-35 flex items-center justify-center"
                            title="下移"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {spot.link && (
                        <a
                          href={spot.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-xl bg-[#EFECE4] text-[#5C5044] inline-flex items-center gap-1"
                        >
                          連結 <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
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
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#2D251E] text-[#FAF8F3]"
                      >
                        <Navigation className="w-3 h-3" /> 導航
                      </a>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
