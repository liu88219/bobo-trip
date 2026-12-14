import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Map as MapIcon,
  Ticket,
  Briefcase,
  Wallet,
  RefreshCw,
  Share2,
  Plus,
  ChevronUp,
  ChevronDown,
  Edit3,
  Check,
  Navigation,
  ExternalLink,
  ChevronDown as CaretDown,
  AlertTriangle,
} from 'lucide-react';
import {
  BoboTripState,
  CATEGORY_STYLE,
  CURRENCY_META,
  SpotItem,
  SpotTag,
  TripPlan,
} from './types/trip';
import { createBlankTrip, createInitialState } from './data/busanStarter';
import {
  buildGoogleMapsSpotUrl,
  buildNaverMapSpotUrl,
  computeDaySchedule,
  getDaysCountdown,
  optimizeSpotsOrder,
} from './utils/tripUtils';
import {
  fetchSharedTrip,
  isUneditedDefaultState,
  loadLocalState,
  loadSavedPasscode,
  mergeTripStates,
  publishSharedTrip,
  pullVaultFromCloud,
  pushVaultToCloud,
  requestPersistentStorage,
  saveLocalState,
  savePasscodeLocally,
  subscribeVaultWakeup,
} from './services/cloudSync';
import { deriveVaultIdentity } from './services/cryptoVault';
import { TripMapView } from './components/TripMapView';
import { SpotModal } from './components/SpotModal';
import { TicketsTab } from './components/TicketsTab';
import { ChecklistTab } from './components/ChecklistTab';
import { BudgetTab } from './components/BudgetTab';
import { ShareModal, VaultTripsModal } from './components/SyncShareModals';

type TabKey = 'itinerary' | 'map' | 'tickets' | 'checklist' | 'budget';

export default function App() {
  const [state, setState] = useState<BoboTripState>(() => createInitialState());
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<TabKey>('itinerary');
  const [activeDayId, setActiveDayId] = useState<string>('day-1');
  const [tagFilter, setTagFilter] = useState<'all' | SpotTag>('all');

  // Cloud vault & share state
  const [passcode, setPasscode] = useState('');
  const [fingerprintBadge, setFingerprintBadge] = useState('');
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'pending'>('idle');
  const [sharedKey, setSharedKey] = useState<string>('');
  const [isReadOnlyShare, setIsReadOnlyShare] = useState(false);

  // Modals & toast
  const [spotModal, setSpotModal] = useState<{ open: boolean; editing: SpotItem | null }>({
    open: false,
    editing: null,
  });
  const [shareOpen, setShareOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const passcodeRef = useRef(passcode);
  passcodeRef.current = passcode;
  const sharedKeyRef = useRef(sharedKey);
  sharedKeyRef.current = sharedKey;
  const syncPendingRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const activeTrip: TripPlan = useMemo(() => {
    return state.trips.find((t) => t.id === state.activeTripId) || state.trips[0];
  }, [state]);

  // Keep activeDayId valid when switching trips
  useEffect(() => {
    if (!activeTrip) return;
    if (!activeTrip.days.some((d) => d.id === activeDayId)) {
      setActiveDayId(activeTrip.days[0]?.id || '');
    }
  }, [activeTrip, activeDayId]);

  const syncWithCloud = useCallback(
    async (passOverride?: string, silent = false) => {
      const activePass = (passOverride ?? passcodeRef.current).trim();
      const sKey = sharedKeyRef.current;

      if (sKey) {
        setSyncStatus('syncing');
        const remoteTrip = await fetchSharedTrip(sKey);
        if (remoteTrip) {
          setState((prev) => {
            const exists = prev.trips.some((t) => t.id === remoteTrip.id);
            const nextTrips = exists
              ? prev.trips.map((t) =>
                  t.id === remoteTrip.id && remoteTrip.updatedAt > t.updatedAt ? remoteTrip : t
                )
              : [remoteTrip, ...prev.trips];
            const next: BoboTripState = {
              ...prev,
              trips: nextTrips,
              activeTripId: remoteTrip.id,
              updatedAt: Math.max(prev.updatedAt, remoteTrip.updatedAt),
            };
            saveLocalState(next);
            return next;
          });
          setSyncStatus('synced');
          if (!silent) showToast('🔄 已同步最新共編行程！');
          return;
        }
        setSyncStatus('pending');
        if (!silent) showToast('⚠️ 暫時無法連線共編雲端');
        return;
      }

      if (!activePass) {
        if (!silent) setVaultOpen(true);
        return;
      }

      setSyncStatus('syncing');
      try {
        const pulled = await pullVaultFromCloud(activePass);
        setFingerprintBadge(pulled.fingerprintBadge);
        if (pulled.matchedPasscode !== activePass) {
          setPasscode(pulled.matchedPasscode);
          await savePasscodeLocally(pulled.matchedPasscode);
        }

        const local = stateRef.current;
        if (pulled.state) {
          const merged = mergeTripStates(local, pulled.state);
          setState(merged);
          await saveLocalState(merged);
          // Only push back if local actually had newer user edits
          if (!isUneditedDefaultState(local) && merged.updatedAt > pulled.state.updatedAt) {
            const ok = await pushVaultToCloud(merged, pulled.matchedPasscode);
            setSyncStatus(ok ? 'synced' : 'pending');
            syncPendingRef.current = !ok;
          } else {
            setSyncStatus('synced');
            syncPendingRef.current = false;
          }
        } else if (!isUneditedDefaultState(local)) {
          const ok = await pushVaultToCloud(local, pulled.matchedPasscode);
          setSyncStatus(ok ? 'synced' : 'pending');
          syncPendingRef.current = !ok;
        } else {
          setSyncStatus('synced');
          syncPendingRef.current = false;
        }
        if (!silent) showToast(`🔄 已與雲端保險箱 ${pulled.fingerprintBadge} 對齊完成！`);
      } catch {
        setSyncStatus('pending');
        syncPendingRef.current = true;
        if (!silent) showToast('⚠️ 雲端暫時無回應，資料已安全存於本機保險箱');
      }
    },
    [showToast]
  );

  // Initial bootstrap: persistent storage -> local IDB/LS -> URL share or saved passcode pull
  useEffect(() => {
    let alive = true;
    (async () => {
      await requestPersistentStorage();
      const loaded = await loadLocalState();
      if (!alive) return;
      setState(loaded);

      const params = new URLSearchParams(window.location.search);
      const urlShare = params.get('s') || '';
      const urlRo = params.get('ro') === '1';

      if (urlShare) {
        setSharedKey(urlShare);
        setIsReadOnlyShare(urlRo);
        const remoteTrip = await fetchSharedTrip(urlShare);
        if (alive && remoteTrip) {
          setState((prev) => {
            const nextTrips = prev.trips.some((t) => t.id === remoteTrip.id)
              ? prev.trips.map((t) => (t.id === remoteTrip.id ? remoteTrip : t))
              : [remoteTrip, ...prev.trips];
            const next: BoboTripState = {
              ...prev,
              trips: nextTrips,
              activeTripId: remoteTrip.id,
              updatedAt: Math.max(prev.updatedAt, remoteTrip.updatedAt),
            };
            saveLocalState(next);
            return next;
          });
          setSyncStatus('synced');
        }
      } else {
        const savedPass = await loadSavedPasscode();
        if (alive && savedPass) {
          setPasscode(savedPass);
          const id = await deriveVaultIdentity(savedPass);
          if (alive) setFingerprintBadge(id.fingerprintBadge);
          setTimeout(() => {
            if (alive) syncWithCloud(savedPass, true);
          }, 50);
        }
      }
      if (alive) setHydrated(true);
    })();
    return () => {
      alive = false;
    };
  }, [syncWithCloud]);

  // Real-time ntfy SSE wakeup + visibilitychange / focus / online auto-sync
  useEffect(() => {
    if (!passcode && !sharedKey) return;
    let cleanupSse = () => {};
    let cancelled = false;

    if (sharedKey) {
      cleanupSse = subscribeVaultWakeup(`bobotrip_share_sse_${sharedKey}`, () => {
        if (!cancelled) syncWithCloud(undefined, true);
      });
    } else if (passcode) {
      deriveVaultIdentity(passcode).then((id) => {
        if (!cancelled) {
          cleanupSse = subscribeVaultWakeup(id.sseTopic, () => {
            if (!cancelled) syncWithCloud(passcode, true);
          });
        }
      });
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        syncWithCloud(undefined, true);
      }
    };
    const onFocus = () => syncWithCloud(undefined, true);
    const onOnline = async () => {
      if (syncPendingRef.current && passcodeRef.current) {
        const ok = await pushVaultToCloud(stateRef.current, passcodeRef.current);
        setSyncStatus(ok ? 'synced' : 'pending');
        syncPendingRef.current = !ok;
      } else {
        syncWithCloud(undefined, true);
      }
    };

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);

    return () => {
      cancelled = true;
      cleanupSse();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [passcode, sharedKey, syncWithCloud]);

  // Persist & push debounced whenever state changes after user edit
  const pushTimerRef = useRef<number | null>(null);

  const commitState = useCallback(
    (updater: (prev: BoboTripState) => BoboTripState) => {
      setState((prev) => {
        const next = updater(prev);
        saveLocalState(next);

        if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = window.setTimeout(async () => {
          const activePass = passcodeRef.current;
          const sKey = sharedKeyRef.current;
          if (sKey && !isReadOnlyShare) {
            const currentTrip =
              next.trips.find((t) => t.id === next.activeTripId) || next.trips[0];
            setSyncStatus('syncing');
            const res = await publishSharedTrip(currentTrip, sKey);
            setSyncStatus(res.ok ? 'synced' : 'pending');
            syncPendingRef.current = !res.ok;
          } else if (activePass) {
            setSyncStatus('syncing');
            const ok = await pushVaultToCloud(next, activePass);
            setSyncStatus(ok ? 'synced' : 'pending');
            syncPendingRef.current = !ok;
          }
        }, 500);

        return next;
      });
    },
    [isReadOnlyShare]
  );

  const updateActiveTrip = useCallback(
    (updater: (trip: TripPlan) => TripPlan) => {
      if (isReadOnlyShare) return;
      commitState((prev) => {
        const now = Date.now();
        return {
          ...prev,
          updatedAt: now,
          trips: prev.trips.map((t) =>
            t.id === prev.activeTripId ? { ...updater(t), updatedAt: now } : t
          ),
        };
      });
    },
    [commitState, isReadOnlyShare]
  );

  const activeDay = useMemo(
    () => activeTrip.days.find((d) => d.id === activeDayId) || activeTrip.days[0],
    [activeTrip, activeDayId]
  );

  const scheduledSpots = useMemo(() => {
    if (!activeDay) return [];
    const list = computeDaySchedule(activeDay);
    if (tagFilter === 'all') return list;
    return list.filter((s) => s.tags.includes(tagFilter));
  }, [activeDay, tagFilter]);

  const countdown = useMemo(() => getDaysCountdown(activeTrip.startDate), [activeTrip.startDate]);
  const sym = CURRENCY_META[activeTrip.currency].symbol;

  const handleMoveSpot = (idx: number, delta: number) => {
    if (isReadOnlyShare || !activeDay) return;
    const target = idx + delta;
    if (target < 0 || target >= activeDay.spots.length) return;
    updateActiveTrip((t) => ({
      ...t,
      days: t.days.map((d) => {
        if (d.id !== activeDay.id) return d;
        const nextSpots = [...d.spots];
        const tmp = nextSpots[idx];
        nextSpots[idx] = nextSpots[target];
        nextSpots[target] = tmp;
        // Clear fixedTime on moved items so timeline smoothly recalculates
        nextSpots[idx] = { ...nextSpots[idx], fixedTime: undefined };
        nextSpots[target] = { ...nextSpots[target], fixedTime: undefined };
        return { ...d, spots: nextSpots };
      }),
    }));
    showToast('✨ 已調整順序並自動重算時間表！');
  };

  const handleSaveSpot = (spot: SpotItem, targetDayId: string) => {
    updateActiveTrip((t) => ({
      ...t,
      days: t.days.map((d) => {
        const without = d.spots.filter((s) => s.id !== spot.id);
        if (d.id !== targetDayId) return { ...d, spots: without };
        const existedInSameDay = d.spots.some((s) => s.id === spot.id);
        if (existedInSameDay) {
          return { ...d, spots: d.spots.map((s) => (s.id === spot.id ? spot : s)) };
        }
        return { ...d, spots: [...without, spot] };
      }),
    }));
    setActiveDayId(targetDayId);
    setSpotModal({ open: false, editing: null });
    showToast('✅ 行程點已更新！');
  };

  const handleDeleteSpot = (spotId: string) => {
    updateActiveTrip((t) => ({
      ...t,
      days: t.days.map((d) => ({ ...d, spots: d.spots.filter((s) => s.id !== spotId) })),
    }));
    setSpotModal({ open: false, editing: null });
    showToast('🗑️ 已移除該行程點');
  };

  const handleOptimizeDay = (dayId: string) => {
    updateActiveTrip((t) => ({
      ...t,
      days: t.days.map((d) => {
        if (d.id !== dayId) return d;
        const reordered = optimizeSpotsOrder(d.spots).map((s, i) =>
          i === 0 ? s : { ...s, fixedTime: undefined }
        );
        return { ...d, spots: reordered };
      }),
    }));
    showToast('✨ 已依起點位置完成最短動線順路重排！');
  };

  const handleConnectPasscode = async (newPass: string) => {
    setPasscode(newPass);
    await savePasscodeLocally(newPass);
    await syncWithCloud(newPass, false);
  };

  const handleDisconnectPasscode = async () => {
    setPasscode('');
    setFingerprintBadge('');
    setSyncStatus('idle');
    await savePasscodeLocally('');
    showToast('已解除雲端通行碼綁定（本機資料仍保留）');
  };

  const handleImportJson = (jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText) as BoboTripState | TripPlan;
      if ('trips' in parsed && Array.isArray(parsed.trips)) {
        commitState((prev) => mergeTripStates(prev, { ...parsed, updatedAt: Date.now() }));
        showToast('🎉 已無損合併匯入備份檔！');
        setShareOpen(false);
      } else if ('days' in parsed && Array.isArray(parsed.days)) {
        const importedTrip: TripPlan = { ...parsed, updatedAt: Date.now() };
        commitState((prev) => {
          const exists = prev.trips.some((t) => t.id === importedTrip.id);
          return {
            ...prev,
            trips: exists
              ? prev.trips.map((t) => (t.id === importedTrip.id ? importedTrip : t))
              : [importedTrip, ...prev.trips],
            activeTripId: importedTrip.id,
            updatedAt: Date.now(),
          };
        });
        showToast(`🎉 已匯入「${importedTrip.title}」！`);
        setShareOpen(false);
      } else {
        showToast('⚠️ 檔案格式不符合 BoboTrip 備份檔');
      }
    } catch {
      showToast('⚠️ JSON 解析失敗，請確認檔案完整');
    }
  };

  if (!hydrated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#ECE8DF] text-[#5C5044] text-sm font-bold">
        🧸 正在載入 Quokka &amp; BOBO 行程本…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#ECE8DF] text-[#2D251E] pb-24">
      {/* Sticky Cream Top Header */}
      <header className="sticky top-0 z-30 bg-[#FAF8F3]/95 backdrop-blur-md border-b border-[#DDD7C9]">
        <div className="max-w-2xl mx-auto px-3.5 py-2.5 flex items-center justify-between gap-2">
          <button
            onClick={() => setVaultOpen(true)}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
            <img
              src="./icon-192.png"
              alt="BoboTrip"
              className="w-9 h-9 rounded-[11px] shadow-sm border border-[#E6BC52] shrink-0"
            />
            <div className="min-w-0">
              <div className="text-sm font-extrabold leading-tight flex items-center gap-1 truncate">
                <span className="truncate">{activeTrip.title}</span>
                <CaretDown className="w-3.5 h-3.5 text-[#8A7E70] shrink-0" />
              </div>
              <div className="text-[11px] font-bold text-[#8A7E70] flex items-center gap-1.5 mt-0.5">
                <span>
                  {activeTrip.startDate} ～ {activeTrip.endDate}
                </span>
                {fingerprintBadge && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#EFECE4] text-[#5C5044]">
                    {fingerprintBadge}
                  </span>
                )}
                {syncStatus === 'pending' && (
                  <span className="px-1.5 rounded-full bg-[#C83D33]/15 text-[#C83D33]">
                    待同步
                  </span>
                )}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => syncWithCloud(undefined, false)}
              className="inline-flex items-center gap-1 px-2.5 h-9 rounded-xl bg-[#EFECE4] border border-[#DDD7C9] text-xs font-extrabold text-[#2D251E] doodle-btn"
              title="雲端同步"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#C48E63] ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">雲端同步</span>
            </button>
            <button
              onClick={() => setShareOpen(true)}
              className="inline-flex items-center gap-1 px-3 h-9 rounded-xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-extrabold doodle-btn"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>分享</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-2xl mx-auto px-3.5 pt-3.5 space-y-3.5">
        {isReadOnlyShare && (
          <div className="doodle-card p-3 bg-[#F2CA62]/25 border-[#E6BC52] flex items-center justify-between gap-2 text-xs font-bold">
            <div className="flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-[#8B5E00] shrink-0" />
              <span>目前為唯讀檢視模式（無法修改）</span>
            </div>
            <button
              onClick={() => {
                setIsReadOnlyShare(false);
                setSharedKey('');
                window.history.replaceState({}, '', window.location.pathname);
                showToast('✅ 已複製為妳自己的可編輯版本！');
              }}
              className="px-2.5 py-1 rounded-full bg-[#2D251E] text-[#FAF8F3] shrink-0"
            >
              另存我的版本
            </button>
          </div>
        )}

        {/* TAB 1: ITINERARY */}
        {tab === 'itinerary' && (
          <div className="space-y-3.5">
            {/* Dinotaeng Quokka & BOBO Travel Hero Banner */}
            <div className="rounded-[1.5rem] overflow-hidden border-[1.5px] border-[#DDD7C9] bg-[#DBD7CA] relative shadow-sm">
              <img
                src="./hero-bobo-trip.webp"
                alt="Quokka & BOBO Travel"
                className="w-full h-40 sm:h-48 object-cover block"
              />
              <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-[#F2CA62] text-[#3F2E0C] text-xs font-extrabold shadow-sm">
                {countdown.label}
              </span>
              {activeTrip.splitMatesUrl && (
                <a
                  href={activeTrip.splitMatesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute bottom-3 right-3 px-3 py-1 rounded-full bg-[#FAF8F3]/95 border border-[#DDD7C9] text-xs font-extrabold text-[#2D251E] inline-flex items-center gap-1 shadow-sm"
                >
                  💸 分帳群組 <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {/* Day selector pills */}
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {activeTrip.days.map((d) => (
                <button
                  key={d.id}
                  onClick={() => setActiveDayId(d.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap border transition-colors ${
                    d.id === activeDay?.id
                      ? 'bg-[#2D251E] text-[#FAF8F3] border-[#2D251E]'
                      : 'bg-[#FAF8F3] text-[#5C5044] border-[#DDD7C9]'
                  }`}
                >
                  {d.label}
                </button>
              ))}
              {!isReadOnlyShare && (
                <button
                  onClick={() => {
                    const num = activeTrip.days.filter((d) => !d.isBackup).length + 1;
                    const newDay = {
                      id: `day-${Date.now().toString(36)}`,
                      label: `Day ${num}`,
                      theme: '自由新增日',
                      startTime: '09:30',
                      spots: [],
                    };
                    updateActiveTrip((t) => {
                      const backupIdx = t.days.findIndex((d) => d.isBackup);
                      const copy = [...t.days];
                      if (backupIdx >= 0) copy.splice(backupIdx, 0, newDay);
                      else copy.push(newDay);
                      return { ...t, days: copy };
                    });
                    setActiveDayId(newDay.id);
                    showToast(`➕ 已新增 Day ${num}！`);
                  }}
                  className="px-3 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap border border-dashed border-[#C48E63] text-[#8B5E3C] bg-[#FAF8F3]/70"
                >
                  ＋加一天
                </button>
              )}
            </div>

            {/* Day Theme + Filter + Add Spot Bar */}
            {activeDay && (
              <div className="doodle-card p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#2D251E] truncate">
                      {activeDay.theme}
                    </div>
                    {!activeDay.isBackup && (
                      <div className="text-xs text-[#8A7E70] flex items-center gap-2 mt-0.5">
                        <span>出發基準時間：</span>
                        {!isReadOnlyShare ? (
                          <input
                            type="time"
                            value={activeDay.startTime}
                            onChange={(e) =>
                              updateActiveTrip((t) => ({
                                ...t,
                                days: t.days.map((d) =>
                                  d.id === activeDay.id ? { ...d, startTime: e.target.value } : d
                                ),
                              }))
                            }
                            className="bg-[#EFECE4] rounded-lg px-2 py-0.5 font-extrabold text-[#2D251E] text-xs"
                          />
                        ) : (
                          <span className="font-bold">{activeDay.startTime}</span>
                        )}
                      </div>
                    )}
                  </div>
                  {!isReadOnlyShare && (
                    <button
                      onClick={() => setSpotModal({ open: true, editing: null })}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-2xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-extrabold shrink-0 doodle-btn"
                    >
                      <Plus className="w-3.5 h-3.5" /> 新增景點
                    </button>
                  )}
                </div>

                <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                  {(['all', '必去', 'VBP免費', '需預約', '雨備', 'SES'] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setTagFilter(f)}
                      className={`px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap border ${
                        tagFilter === f
                          ? 'bg-[#C48E63] text-[#FAF8F3] border-[#C48E63]'
                          : 'bg-[#EFECE4] text-[#5C5044] border-[#E3DDD0]'
                      }`}
                    >
                      {f === 'all' ? '全部' : f}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Timeline Spot Cards */}
            <div className="space-y-2.5">
              {scheduledSpots.length === 0 ? (
                <div className="doodle-card p-6 text-center space-y-2">
                  <div className="text-2xl">🧸🍡</div>
                  <div className="text-sm font-extrabold text-[#2D251E]">
                    這一天還沒有符合條件的行程點
                  </div>
                  <div className="text-xs text-[#8A7E70]">
                    點上方「＋ 新增景點」加入想去的美食、咖啡廳或景點！
                  </div>
                </div>
              ) : (
                scheduledSpots.map((spot) => {
                  const cat = CATEGORY_STYLE[spot.category];
                  return (
                    <React.Fragment key={spot.id}>
                      <div
                        className={`doodle-card p-3.5 space-y-2 transition-opacity ${
                          spot.done ? 'opacity-70' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {!activeDay?.isBackup && (
                                <span className="text-xs font-black text-[#C48E63] tabular-nums">
                                  {spot.computedStart}–{spot.computedEnd}
                                  {spot.fixedTime ? ' 📌' : ''}
                                </span>
                              )}
                              <span
                                className={`px-2 py-0.5 rounded-full text-xs font-bold ${cat.badgeClass}`}
                              >
                                {cat.emoji} {spot.category}
                              </span>
                              {spot.tags.map((tg) => (
                                <span
                                  key={tg}
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                                    tg === 'VBP免費'
                                      ? 'bg-[#2DB400]/15 text-[#1B6E00]'
                                      : tg === '需預約'
                                        ? 'bg-[#C83D33]/15 text-[#C83D33]'
                                        : tg === 'SES'
                                          ? 'bg-[#1E3158]/15 text-[#1E3158]'
                                          : 'bg-[#F2CA62]/40 text-[#59400A]'
                                  }`}
                                >
                                  {tg}
                                </span>
                              ))}
                            </div>
                            <h3
                              className={`text-[15px] font-extrabold text-[#2D251E] mt-1 leading-snug ${
                                spot.done ? 'line-through' : ''
                              }`}
                            >
                              {spot.title}
                            </h3>
                            {spot.localName && (
                              <div className="text-xs font-semibold text-[#8A7E70] mt-0.5">
                                {spot.localName}
                              </div>
                            )}
                          </div>

                          {!isReadOnlyShare && (
                            <div className="flex items-center gap-1 shrink-0">
                              {tagFilter === 'all' && (
                                <>
                                  <button
                                    onClick={() => handleMoveSpot(spot.indexInDay, -1)}
                                    className="w-7 h-7 rounded-lg bg-[#EFECE4] border border-[#DDD7C9] flex items-center justify-center text-[#5C5044]"
                                    title="往上移"
                                  >
                                    <ChevronUp className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => handleMoveSpot(spot.indexInDay, 1)}
                                    className="w-7 h-7 rounded-lg bg-[#EFECE4] border border-[#DDD7C9] flex items-center justify-center text-[#5C5044]"
                                    title="往下移"
                                  >
                                    <ChevronDown className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                              <button
                                onClick={() => setSpotModal({ open: true, editing: spot })}
                                className="w-7 h-7 rounded-lg bg-[#EFECE4] border border-[#DDD7C9] flex items-center justify-center text-[#5C5044]"
                                title="編輯景點"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="text-xs text-[#5C5044] space-y-1 leading-relaxed">
                          {spot.transport && <div>🚇 {spot.transport}</div>}
                          <div className="text-[#8A7E70]">
                            ⏱️ 停留 {spot.durationMins} 分鐘
                            {spot.cost
                              ? ` · 預估 ${sym}${spot.cost.toLocaleString()} (≈ NT$${Math.round(
                                  spot.cost *
                                    (activeTrip.exchangeRateToTwd ||
                                      CURRENCY_META[activeTrip.currency].defaultToTwd)
                                ).toLocaleString()})`
                              : ''}
                          </div>
                          {spot.note && (
                            <div className="doodle-card-soft px-2.5 py-1.5 text-xs text-[#5C5044]">
                              {spot.note}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#EFECE4] text-xs font-extrabold">
                          <button
                            disabled={isReadOnlyShare}
                            onClick={() =>
                              updateActiveTrip((t) => ({
                                ...t,
                                days: t.days.map((d) =>
                                  d.id === activeDay?.id
                                    ? {
                                        ...d,
                                        spots: d.spots.map((s) =>
                                          s.id === spot.id ? { ...s, done: !s.done } : s
                                        ),
                                      }
                                    : d
                                ),
                              }))
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full ${
                              spot.done
                                ? 'bg-[#F2CA62] text-[#3F2E0C]'
                                : 'bg-[#EFECE4] text-[#5C5044]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            {spot.done ? '已打卡' : '標記打卡'}
                          </button>

                          <div className="flex items-center gap-1.5">
                            {spot.link && (
                              <a
                                href={spot.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 rounded-full bg-[#EFECE4] text-[#5C5044] inline-flex items-center gap-1"
                              >
                                連結 <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            <a
                              href={buildNaverMapSpotUrl(spot)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 rounded-full bg-[#2DB400]/15 text-[#1B6E00]"
                            >
                              Naver
                            </a>
                            <a
                              href={buildGoogleMapsSpotUrl(spot)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#2D251E] text-[#FAF8F3]"
                            >
                              <Navigation className="w-3 h-3" /> 導航
                            </a>
                          </div>
                        </div>
                      </div>

                      {!activeDay?.isBackup &&
                        spot.travelMinsAfter > 0 &&
                        spot.indexInDay < (activeDay?.spots.length || 0) - 1 && (
                          <div className="text-center text-xs font-bold text-[#8A7E70] -my-1">
                            ↓ 移動前往下一站約 {spot.travelMinsAfter} 分鐘
                          </div>
                        )}
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 2: INTERACTIVE MAP */}
        {tab === 'map' && (
          <TripMapView
            days={activeTrip.days}
            activeDayId={activeDay?.id || ''}
            onSelectDay={setActiveDayId}
            onOptimizeDay={handleOptimizeDay}
            readOnly={isReadOnlyShare}
          />
        )}

        {/* TAB 3: TICKETS, FLIGHTS, HOTELS & TAXI CARD */}
        {tab === 'tickets' && (
          <TicketsTab
            trip={activeTrip}
            readOnly={isReadOnlyShare}
            onUpdateTrip={updateActiveTrip}
            onToast={showToast}
          />
        )}

        {/* TAB 4: PACKING & SHOPPING */}
        {tab === 'checklist' && (
          <ChecklistTab
            trip={activeTrip}
            readOnly={isReadOnlyShare}
            onUpdateTrip={updateActiveTrip}
          />
        )}

        {/* TAB 5: BUDGET & SPLITMATES INTEGRATION */}
        {tab === 'budget' && (
          <BudgetTab
            trip={activeTrip}
            readOnly={isReadOnlyShare}
            onUpdateTrip={updateActiveTrip}
            onToast={showToast}
          />
        )}
      </main>

      {/* Bottom 5-Tab Navigation Bar */}
      <nav className="fixed bottom-0 inset-x-0 z-30 bg-[#FAF8F3]/95 backdrop-blur-md border-t border-[#DDD7C9] pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-2xl mx-auto px-2 py-1.5 grid grid-cols-5 gap-1">
          {[
            { key: 'itinerary' as TabKey, label: '行程', Icon: CalendarDays },
            { key: 'map' as TabKey, label: '地圖', Icon: MapIcon },
            { key: 'tickets' as TabKey, label: '票券', Icon: Ticket },
            { key: 'checklist' as TabKey, label: '清單', Icon: Briefcase },
            { key: 'budget' as TabKey, label: '預算', Icon: Wallet },
          ].map(({ key, label, Icon }) => {
            const active = tab === key;
            return (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-xs font-extrabold transition-colors ${
                  active
                    ? 'bg-[#F2CA62] text-[#3F2E0C]'
                    : 'text-[#8A7E70] hover:text-[#2D251E]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="mt-0.5">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 max-w-sm w-[92%] px-4 py-2.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-extrabold text-center shadow-xl">
          {toast}
        </div>
      )}

      {/* Spot Add/Edit Modal */}
      {spotModal.open && activeDay && (
        <SpotModal
          initial={spotModal.editing}
          days={activeTrip.days}
          currentDayId={activeDay.id}
          currencySymbol={sym}
          onClose={() => setSpotModal({ open: false, editing: null })}
          onSave={handleSaveSpot}
          onDelete={spotModal.editing ? handleDeleteSpot : undefined}
        />
      )}

      {/* Share & Export Modal */}
      {shareOpen && (
        <ShareModal
          trip={activeTrip}
          state={state}
          activeShareKey={sharedKey}
          onShareKeyCreated={(k) => setSharedKey(k)}
          onImportJson={handleImportJson}
          onClose={() => setShareOpen(false)}
          onToast={showToast}
        />
      )}

      {/* Vault & Trips Switcher Modal */}
      {vaultOpen && (
        <VaultTripsModal
          state={state}
          passcode={passcode}
          fingerprintBadge={fingerprintBadge}
          syncStatus={syncStatus}
          onConnectPasscode={handleConnectPasscode}
          onDisconnectPasscode={handleDisconnectPasscode}
          onSelectTrip={(id) => commitState((prev) => ({ ...prev, activeTripId: id }))}
          onCreateTrip={(title, dest, start, daysCount) => {
            const created = createBlankTrip(title, dest, start, daysCount);
            commitState((prev) => ({
              ...prev,
              trips: [created, ...prev.trips],
              activeTripId: created.id,
              updatedAt: Date.now(),
            }));
            showToast(`🎉 已建立新旅程「${created.title}」！`);
          }}
          onDeleteTrip={(tripId) => {
            commitState((prev) => {
              const remaining = prev.trips.filter((t) => t.id !== tripId);
              if (remaining.length === 0) return prev;
              const now = Date.now();
              return {
                ...prev,
                trips: remaining,
                activeTripId:
                  prev.activeTripId === tripId ? remaining[0].id : prev.activeTripId,
                deletedTripIds: { ...(prev.deletedTripIds || {}), [tripId]: now },
                updatedAt: now,
              };
            });
            showToast('🗑️ 已刪除旅程（含墓碑同步紀錄）');
          }}
          onRestoreSnapshot={(json) => {
            try {
              const restored = JSON.parse(json) as BoboTripState;
              commitState(() => ({ ...restored, updatedAt: Date.now() }));
              showToast('🛟 已從本機歷史快照還原！');
            } catch {
              showToast('⚠️ 快照還原失敗');
            }
          }}
          onClose={() => setVaultOpen(false)}
        />
      )}
    </div>
  );
}
