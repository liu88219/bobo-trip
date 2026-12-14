import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Map as MapIcon,
  Ticket,
  Briefcase,
  Wallet,
  RefreshCw,
  Share2,
  Plus,
  ExternalLink,
  ChevronDown as CaretDown,
  AlertTriangle,
  ChevronsUpDown,
  Film,
  Edit3,
  Bookmark,
} from 'lucide-react';
import {
  BoboTripState,
  CURRENCY_META,
  SpotItem,
  SpotTag,
  TripPlan,
} from './types/trip';
import { createBlankTrip, createInitialState } from './data/busanStarter';
import {
  computeDaySchedule,
  getDaysCountdown,
  optimizeSpotsOrder,
  reorderList,
} from './utils/tripUtils';
import {
  fetchSharedTrip,
  isUneditedDefaultState,
  loadLocalState,
  loadSavedPasscode,
  mergeTripStates,
  publishSharedTrip,
  pullReelConfigFromVault,
  pullVaultFromCloud,
  pushReelConfigToVault,
  pushVaultToCloud,
  requestPersistentStorage,
  saveLocalState,
  savePasscodeLocally,
  subscribeVaultWakeup,
} from './services/cloudSync';
import { deriveVaultIdentity } from './services/cryptoVault';
import { TimelineList } from './components/TimelineList';
import { AgendaDrawerView } from './components/AgendaDrawerView';
import { WishlistPool } from './components/WishlistPool';
import { TripMapView } from './components/TripMapView';
import { SpotModal, WISHLIST_TARGET_ID } from './components/SpotModal';
import { TicketsTab } from './components/TicketsTab';
import { ChecklistTab } from './components/ChecklistTab';
import { BudgetTab } from './components/BudgetTab';
import { ShareModal, VaultTripsModal } from './components/SyncShareModals';
import { ReelImportModal } from './components/ReelImportModal';
import { loadReelConfig, ReelImporterConfig, saveReelConfig } from './services/reelImporter';

type TabKey = 'itinerary' | 'map' | 'tickets' | 'checklist' | 'budget';

const TEXT_SIZE_KEY = 'bobotrip_text_lg_v1';

export default function App() {
  const [state, setState] = useState<BoboTripState>(() => createInitialState());
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<TabKey>('itinerary');
  const [activeDayId, setActiveDayId] = useState<string>('day-1');
  const [tagFilter, setTagFilter] = useState<'all' | SpotTag>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [largeText, setLargeText] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TEXT_SIZE_KEY) === '1';
    } catch {
      return false;
    }
  });

  // Cloud vault & share state
  const [passcode, setPasscode] = useState('');
  const [fingerprintBadge, setFingerprintBadge] = useState('');
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'pending'>('idle');
  const [sharedKey, setSharedKey] = useState<string>('');
  const [isReadOnlyShare, setIsReadOnlyShare] = useState(false);
  const [viewMode, setViewMode] = useState<'timeline' | 'agenda'>('timeline');
  const [itinerarySection, setItinerarySection] = useState<'days' | 'wishlist'>('days');

  // Inline Day Title/Theme Edit state
  const [editingDayId, setEditingDayId] = useState<string | null>(null);
  const [editDayLabel, setEditDayLabel] = useState('');
  const [editDayTheme, setEditDayTheme] = useState('');

  // Modals & toast
  const [spotModal, setSpotModal] = useState<{
    open: boolean;
    editing: SpotItem | null;
    defaultTargetId?: string;
  }>({
    open: false,
    editing: null,
  });
  const [shareOpen, setShareOpen] = useState(false);
  const [vaultState, setVaultState] = useState<{ open: boolean; editTripId: string | null }>({
    open: false,
    editTripId: null,
  });
  const [reelOpen, setReelOpen] = useState(false);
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

  const toggleLargeText = () => {
    setLargeText((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(TEXT_SIZE_KEY, next ? '1' : '0');
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const activeTrip: TripPlan = useMemo(() => {
    return state.trips.find((t) => t.id === state.activeTripId) || state.trips[0];
  }, [state]);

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
        if (!silent) setVaultState({ open: true, editTripId: null });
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

        // Also sync encrypted private Reel Importer config if missing locally
        const localReelCfg = loadReelConfig();
        if (!localReelCfg.workerUrl || !localReelCfg.apifyToken || !localReelCfg.geminiApiKey) {
          const remoteCfgJson = await pullReelConfigFromVault(pulled.matchedPasscode);
          if (remoteCfgJson) {
            try {
              const remoteCfg = JSON.parse(remoteCfgJson) as Partial<ReelImporterConfig>;
              saveReelConfig({
                workerUrl: localReelCfg.workerUrl || remoteCfg.workerUrl || '',
                apifyToken: localReelCfg.apifyToken || remoteCfg.apifyToken || '',
                geminiApiKey: localReelCfg.geminiApiKey || remoteCfg.geminiApiKey || '',
              });
            } catch {
              // Ignore invalid remote config
            }
          }
        }

        const local = stateRef.current;
        if (pulled.state) {
          const merged = mergeTripStates(local, pulled.state);
          setState(merged);
          await saveLocalState(merged);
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

  // Initial bootstrap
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
      const urlView = params.get('v') === '3' ? 'agenda' : 'timeline';
      if (alive && urlView === 'agenda') setViewMode('agenda');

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

  // Real-time wakeup + visibilitychange / focus / online auto-sync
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

  const availableTags = useMemo(() => {
    const present = new Set<SpotTag>();
    for (const d of activeTrip.days) {
      for (const s of d.spots) {
        for (const tg of s.tags) present.add(tg);
      }
    }
    return (['必去', 'VBP免費', '需預約', '雨備', 'SES'] as SpotTag[]).filter((t) =>
      present.has(t)
    );
  }, [activeTrip]);

  const countdown = useMemo(() => getDaysCountdown(activeTrip.startDate), [activeTrip.startDate]);
  const sym = CURRENCY_META[activeTrip.currency].symbol;

  const allExpanded = useMemo(
    () => scheduledSpots.length > 0 && scheduledSpots.every((s) => !!expandedIds[s.id]),
    [scheduledSpots, expandedIds]
  );

  const handleToggleAllExpand = () => {
    if (allExpanded) {
      setExpandedIds({});
    } else {
      const next: Record<string, boolean> = {};
      scheduledSpots.forEach((s) => {
        next[s.id] = true;
      });
      setExpandedIds(next);
    }
  };

  const handleReorderSpot = (fromIndex: number, toIndex: number) => {
    if (isReadOnlyShare || !activeDay) return;
    if (fromIndex === toIndex) return;
    updateActiveTrip((t) => ({
      ...t,
      days: t.days.map((d) => {
        if (d.id !== activeDay.id) return d;
        const reordered = reorderList(d.spots, fromIndex, toIndex);
        // Clear fixedTime on moved item so its timestamp flows cleanly in its new slot
        const updated = reordered.map((s, i) =>
          i === toIndex ? { ...s, fixedTime: undefined } : s
        );
        return { ...d, spots: updated };
      }),
    }));
    showToast('✨ 已移動順序並自動重算時間表！');
  };

  const handleSaveSpot = (spot: SpotItem, targetDayId: string) => {
    updateActiveTrip((t) => {
      const cleanedDays = t.days.map((d) => ({
        ...d,
        spots: d.spots.filter((s) => s.id !== spot.id),
      }));
      const cleanedWishlist = (t.wishlist || []).filter((s) => s.id !== spot.id);

      if (targetDayId === WISHLIST_TARGET_ID) {
        const existedInWishlist = (t.wishlist || []).some((s) => s.id === spot.id);
        return {
          ...t,
          days: cleanedDays,
          wishlist: existedInWishlist
            ? (t.wishlist || []).map((s) => (s.id === spot.id ? spot : s))
            : [...cleanedWishlist, spot],
        };
      }

      return {
        ...t,
        wishlist: cleanedWishlist,
        days: t.days.map((d) => {
          const without = d.spots.filter((s) => s.id !== spot.id);
          if (d.id !== targetDayId) return { ...d, spots: without };
          const existedInSameDay = d.spots.some((s) => s.id === spot.id);
          if (existedInSameDay) {
            return { ...d, spots: d.spots.map((s) => (s.id === spot.id ? spot : s)) };
          }
          return { ...d, spots: [...without, spot] };
        }),
      };
    });
    if (targetDayId === WISHLIST_TARGET_ID) {
      setItinerarySection('wishlist');
      showToast('📌 已存進「想去清單」！隨時可按順路推薦排進各天');
    } else {
      setItinerarySection('days');
      setActiveDayId(targetDayId);
      showToast('✅ 行程點已更新！');
    }
    setSpotModal({ open: false, editing: null });
  };

  const handleDeleteSpot = (spotId: string) => {
    updateActiveTrip((t) => ({
      ...t,
      days: t.days.map((d) => ({ ...d, spots: d.spots.filter((s) => s.id !== spotId) })),
      wishlist: (t.wishlist || []).filter((s) => s.id !== spotId),
    }));
    setSpotModal({ open: false, editing: null });
    showToast('🗑️ 已移除該地點');
  };

  const handleAddExtractedSpots = (items: Array<{ targetDayId: string; spot: SpotItem }>) => {
    if (items.length === 0) return;
    updateActiveTrip((t) => {
      const toWishlist = items
        .filter((it) => it.targetDayId === WISHLIST_TARGET_ID)
        .map((it) => it.spot);
      return {
        ...t,
        wishlist: [...(t.wishlist || []), ...toWishlist],
        days: t.days.map((d) => {
          const toAdd = items.filter((it) => it.targetDayId === d.id).map((it) => it.spot);
          if (toAdd.length === 0) return d;
          return { ...d, spots: [...d.spots, ...toAdd] };
        }),
      };
    });
    const uniqueTargets = Array.from(new Set(items.map((it) => it.targetDayId)));
    if (uniqueTargets.length === 1 && uniqueTargets[0] === WISHLIST_TARGET_ID) {
      setItinerarySection('wishlist');
      showToast(`📌 已把 ${items.length} 個地點存進「想去清單」！`);
      return;
    }
    if (uniqueTargets.length === 1) {
      setItinerarySection('days');
      setActiveDayId(uniqueTargets[0]);
    }
    showToast(`🎉 已把 ${items.length} 個影片景點加入行程並定位上地圖！`);
  };

  const handleApplyWishlistSuggestions = (
    assignments: Array<{ spotId: string; targetDayId: string }>,
    optimizeAfter: boolean
  ) => {
    if (assignments.length === 0) return;
    const assignMap = new Map(assignments.map((a) => [a.spotId, a.targetDayId]));
    const touchedDayIds = new Set(assignments.map((a) => a.targetDayId));

    updateActiveTrip((t) => {
      const currentWish = t.wishlist || [];
      const movingByDay = new Map<string, SpotItem[]>();
      const remainingWish: SpotItem[] = [];

      for (const s of currentWish) {
        const dest = assignMap.get(s.id);
        if (dest) {
          if (!movingByDay.has(dest)) movingByDay.set(dest, []);
          movingByDay.get(dest)!.push(s);
        } else {
          remainingWish.push(s);
        }
      }

      const nextDays = t.days.map((d) => {
        const incoming = movingByDay.get(d.id);
        if (!incoming || incoming.length === 0) return d;
        const combined = [...d.spots, ...incoming];
        if (optimizeAfter && !d.isBackup && combined.length >= 3) {
          const ordered = optimizeSpotsOrder(combined).map((s, i) =>
            i === 0 ? s : { ...s, fixedTime: undefined }
          );
          return { ...d, spots: ordered };
        }
        return { ...d, spots: combined };
      });

      return { ...t, wishlist: remainingWish, days: nextDays };
    });

    const firstDay = Array.from(touchedDayIds)[0];
    setItinerarySection('days');
    if (firstDay) setActiveDayId(firstDay);
    showToast(`✨ 已順路把 ${assignments.length} 個想去地點排進行程！`);
  };

  const handleReelConfigSaved = (cfg: ReelImporterConfig) => {
    if (passcodeRef.current) {
      pushReelConfigToVault(JSON.stringify(cfg), passcodeRef.current).catch(() => {});
    }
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
      <div className="min-h-screen flex items-center justify-center bg-[#ECE8DF] text-[#5C5044] text-sm font-semibold">
        🧸 正在載入 Quokka &amp; BOBO 行程本…
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen bg-[#ECE8DF] text-[#2D251E] pb-24 ${largeText ? 'bobo-text-lg' : ''}`}
    >
      {/* Sticky Cream Top Header */}
      <header className="sticky top-0 z-30 bg-[#FAF8F3]/95 backdrop-blur-md border-b border-[#DDD7C9]">
        <div className="max-w-2xl mx-auto px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              onClick={() => setVaultState({ open: true, editTripId: null })}
              className="flex items-center gap-2.5 min-w-0 text-left"
            >
              <img
                src="./icon-192.png"
                alt="BoboTrip"
                className="w-9 h-9 rounded-[11px] shadow-sm border border-[#E6BC52] shrink-0"
              />
              <div className="min-w-0">
                <div className="text-[14.5px] font-bold leading-tight flex items-center gap-1 truncate">
                  <span className="truncate">{activeTrip.title}</span>
                  <CaretDown className="w-3.5 h-3.5 text-[#8A7E70] shrink-0" />
                </div>
                <div className="text-[11.5px] font-medium text-[#7A6E61] flex items-center gap-1.5 mt-0.5 tabular-nums">
                  <span>
                    {activeTrip.startDate} ～ {activeTrip.endDate}
                  </span>
                  {fingerprintBadge && (
                    <span className="px-1.5 rounded-full bg-[#EFECE4] text-[#5C5044] font-semibold">
                      {fingerprintBadge}
                    </span>
                  )}
                  {syncStatus === 'pending' && (
                    <span className="px-1.5 rounded-full bg-[#C83D33]/15 text-[#C83D33] font-semibold">
                      待同步
                    </span>
                  )}
                </div>
              </div>
            </button>
            {!isReadOnlyShare && (
              <button
                onClick={() => setVaultState({ open: true, editTripId: activeTrip.id })}
                className="w-7 h-7 rounded-lg bg-[#EFECE4] border border-[#DDD7C9] flex items-center justify-center text-[#5C5044] shrink-0"
                title="修改行程名稱與日期"
                aria-label="修改行程名稱與日期"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={toggleLargeText}
              className={`px-2.5 h-9 rounded-xl border text-xs font-bold transition-colors ${
                largeText
                  ? 'bg-[#2D251E] text-[#FAF8F3] border-[#2D251E]'
                  : 'bg-[#EFECE4] text-[#5C5044] border-[#DDD7C9]'
              }`}
              title="切換大字／標準字體"
            >
              {largeText ? '大字' : '標準'}
            </button>
            <button
              onClick={() => syncWithCloud(undefined, false)}
              className="inline-flex items-center gap-1 px-2.5 h-9 rounded-xl bg-[#EFECE4] border border-[#DDD7C9] text-xs font-semibold text-[#2D251E] doodle-btn"
              title="雲端同步"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#C48E63] ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">雲端同步</span>
            </button>
            <button
              onClick={() => setShareOpen(true)}
              className="inline-flex items-center gap-1 px-3 h-9 rounded-xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-bold doodle-btn"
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
          <div className="doodle-card p-3 bg-[#F2CA62]/25 border-[#E6BC52] flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <div className="flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-[#8B5E00] shrink-0" />
              <span>
                {viewMode === 'agenda'
                  ? '旅伴專屬「③ 極速總覽清單」（點任一列看詳情）'
                  : '目前為唯讀檢視模式（無法修改）'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() =>
                  setViewMode((v) => (v === 'agenda' ? 'timeline' : 'agenda'))
                }
                className="px-2.5 py-1 rounded-full bg-[#FAF8F3] border border-[#DDD7C9] text-[#2D251E]"
              >
                {viewMode === 'agenda' ? '切①時間軸' : '切③清單'}
              </button>
              <button
                onClick={() => {
                  setIsReadOnlyShare(false);
                  setSharedKey('');
                  setViewMode('timeline');
                  window.history.replaceState({}, '', window.location.pathname);
                  showToast('✅ 已複製為妳自己的可編輯版本！');
                }}
                className="px-2.5 py-1 rounded-full bg-[#2D251E] text-[#FAF8F3]"
              >
                另存我的版本
              </button>
            </div>
          </div>
        )}

        {/* TAB 1: ITINERARY (DAYS TIMELINE vs WISHLIST POOL vs STYLE 3 AGENDA) */}
        {tab === 'itinerary' && viewMode === 'agenda' && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-[#7A6E61]">
                👀 旅伴「③ 極速清單」總覽檢視
              </span>
              {!isReadOnlyShare && (
                <button
                  onClick={() => setViewMode('timeline')}
                  className="px-3 py-1 rounded-full bg-[#2D251E] text-[#FAF8F3] text-xs font-semibold"
                >
                  ← 切回 ① 時間軸編輯
                </button>
              )}
            </div>
            <AgendaDrawerView
              trip={activeTrip}
              activeDayId={activeDay?.id || ''}
              onSelectDay={setActiveDayId}
            />
          </div>
        )}

        {tab === 'itinerary' && viewMode === 'timeline' && (
          <div className="space-y-3.5">
            {/* Compact Dinotaeng Travel Hero Banner */}
            <div className="rounded-[1.4rem] overflow-hidden border border-[#DDD7C9] bg-[#DBD7CA] relative shadow-sm">
              <img
                src="./hero-bobo-trip.webp"
                alt="Quokka & BOBO Travel"
                className="w-full h-32 sm:h-40 object-cover block"
              />
              <span className="absolute top-2.5 left-2.5 px-3 py-1 rounded-full bg-[#F2CA62] text-[#3F2E0C] text-xs font-bold shadow-sm">
                {countdown.label}
              </span>
              {activeTrip.splitMatesUrl && (
                <a
                  href={activeTrip.splitMatesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute bottom-2.5 right-2.5 px-3 py-1 rounded-full bg-[#FAF8F3]/95 border border-[#DDD7C9] text-xs font-bold text-[#2D251E] inline-flex items-center gap-1 shadow-sm"
                >
                  💸 分帳群組 <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {/* Clean 2-Mode Switcher: Daily Timeline vs Wishlist Pool */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#E3DDD0]/80 text-xs font-bold">
              <button
                type="button"
                onClick={() => setItinerarySection('days')}
                className={`py-2 rounded-xl transition-colors flex items-center justify-center gap-1.5 ${
                  itinerarySection === 'days'
                    ? 'bg-[#FAF8F3] text-[#2D251E] shadow-sm'
                    : 'text-[#6B5E51]'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5 text-[#C48E63]" />
                <span>每日行程表</span>
              </button>
              <button
                type="button"
                onClick={() => setItinerarySection('wishlist')}
                className={`py-2 rounded-xl transition-colors flex items-center justify-center gap-1.5 ${
                  itinerarySection === 'wishlist'
                    ? 'bg-[#FAF8F3] text-[#2D251E] shadow-sm'
                    : 'text-[#6B5E51]'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5 text-[#C48E63]" />
                <span>📌 想去清單</span>
                {(activeTrip.wishlist?.length || 0) > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#F2CA62] text-[#3F2E0C] text-[11px]">
                    {activeTrip.wishlist?.length}
                  </span>
                )}
              </button>
            </div>

            {itinerarySection === 'wishlist' ? (
              <WishlistPool
                trip={activeTrip}
                readOnly={isReadOnlyShare}
                onAddWishlistSpot={() =>
                  setSpotModal({
                    open: true,
                    editing: null,
                    defaultTargetId: WISHLIST_TARGET_ID,
                  })
                }
                onEditWishlistSpot={(spot) =>
                  setSpotModal({
                    open: true,
                    editing: spot,
                    defaultTargetId: WISHLIST_TARGET_ID,
                  })
                }
                onDeleteWishlistSpot={handleDeleteSpot}
                onMoveSingleToDay={(spot, dayId) => handleSaveSpot(spot, dayId)}
                onApplySuggestions={handleApplyWishlistSuggestions}
                onToast={showToast}
              />
            ) : (
              <>

            {/* Day selector pills */}
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {activeTrip.days.map((d) => (
                <button
                  key={d.id}
                  onClick={() => setActiveDayId(d.id)}
                  className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap border transition-colors ${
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
                  className="px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border border-dashed border-[#C48E63] text-[#8B5E3C] bg-[#FAF8F3]/70"
                >
                  ＋加一天
                </button>
              )}
            </div>

            {/* Clean Day Summary + Inline Day Rename + Filter + Expand All Bar */}
            {activeDay && (
              <div className="doodle-card px-4 py-3 space-y-2.5">
                {editingDayId === activeDay.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      updateActiveTrip((t) => ({
                        ...t,
                        days: t.days.map((d) =>
                          d.id === activeDay.id
                            ? {
                                ...d,
                                label: editDayLabel.trim() || d.label,
                                theme: editDayTheme.trim() || d.theme,
                              }
                            : d
                        ),
                      }));
                      setEditingDayId(null);
                      showToast('✅ 已更新當天標題與主題！');
                    }}
                    className="space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        value={editDayLabel}
                        onChange={(e) => setEditDayLabel(e.target.value)}
                        placeholder="標籤（例：Day 1 · 1/13 三）"
                        className="input-cream py-1.5 text-xs min-w-0"
                      />
                      <input
                        value={editDayTheme}
                        onChange={(e) => setEditDayTheme(e.target.value)}
                        placeholder="當天主題（例：海雲台慢活日）"
                        className="input-cream py-1.5 text-xs min-w-0"
                      />
                    </div>
                    <div className="flex justify-end gap-1.5 text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => setEditingDayId(null)}
                        className="px-3 py-1 rounded-xl bg-[#EFECE4] text-[#5C5044]"
                      >
                        取消
                      </button>
                      <button
                        type="submit"
                        className="px-3.5 py-1 rounded-xl bg-[#2D251E] text-[#FAF8F3]"
                      >
                        儲存
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <div className="text-[15px] font-bold text-[#2D251E] truncate">
                          {activeDay.theme}
                        </div>
                        {!isReadOnlyShare && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDayId(activeDay.id);
                              setEditDayLabel(activeDay.label);
                              setEditDayTheme(activeDay.theme);
                            }}
                            className="p-1 rounded-lg text-[#9A8E80] hover:text-[#2D251E] hover:bg-[#EFECE4] shrink-0"
                            title="修改當天標題與主題"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="text-xs text-[#7A6E61] flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                        {!activeDay.isBackup && (
                          <span className="inline-flex items-center gap-1">
                            <span>出發</span>
                            {!isReadOnlyShare ? (
                              <input
                                type="time"
                                value={activeDay.startTime}
                                onChange={(e) =>
                                  updateActiveTrip((t) => ({
                                    ...t,
                                    days: t.days.map((d) =>
                                      d.id === activeDay.id
                                        ? { ...d, startTime: e.target.value }
                                        : d
                                    ),
                                  }))
                                }
                                className="bg-[#EFECE4] rounded-lg px-2 py-0.5 font-semibold text-[#2D251E] text-xs tabular-nums"
                              />
                            ) : (
                              <span className="font-semibold">{activeDay.startTime}</span>
                            )}
                          </span>
                        )}
                        {!isReadOnlyShare && tagFilter === 'all' && (
                          <span className="text-[#9A8E80]">· 按住 ⋮⋮ 上下拖曳改順序</span>
                        )}
                      </div>
                    </div>
                    {!isReadOnlyShare && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => setReelOpen(true)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-2xl bg-[#EFECE4] border border-[#DDD7C9] text-[#2D251E] text-xs font-bold doodle-btn"
                          title="貼 IG Reels / YouTube 網址抽景點"
                        >
                          <Film className="w-3.5 h-3.5 text-[#C48E63]" /> Reels
                        </button>
                        <button
                          onClick={() =>
                            setSpotModal({
                              open: true,
                              editing: null,
                              defaultTargetId: activeDay.id,
                            })
                          }
                          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-2xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-bold doodle-btn"
                        >
                          <Plus className="w-3.5 h-3.5" /> 新增
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                    {(['all', ...availableTags] as const).map((f) => (
                      <button
                        key={f}
                        onClick={() => setTagFilter(f)}
                        className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap border ${
                          tagFilter === f
                            ? 'bg-[#C48E63] text-[#FAF8F3] border-[#C48E63] font-semibold'
                            : 'bg-[#F1EEE7] text-[#6B5E51] border-[#E5DFD2]'
                        }`}
                      >
                        {f === 'all' ? '全部' : f}
                      </button>
                    ))}
                  </div>

                  {scheduledSpots.length > 0 && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => setViewMode('agenda')}
                        className="px-2.5 py-1 rounded-full bg-[#F1EEE7] border border-[#E5DFD2] text-xs font-medium text-[#6B5E51]"
                        title="切換為 ③ 極速清單模式預覽"
                      >
                        ③清單
                      </button>
                      <button
                        onClick={handleToggleAllExpand}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F1EEE7] border border-[#E5DFD2] text-xs font-medium text-[#6B5E51]"
                      >
                        <ChevronsUpDown className="w-3 h-3" />
                        {allExpanded ? '收合' : '展開'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Style 1 Clean Left-Timeline with Smooth Touch/Desktop Drag Reorder */}
            <TimelineList
              spots={scheduledSpots}
              isBackupDay={!!activeDay?.isBackup}
              canDrag={tagFilter === 'all'}
              readOnly={isReadOnlyShare}
              currency={activeTrip.currency}
              exchangeRateToTwd={activeTrip.exchangeRateToTwd}
              expandedIds={expandedIds}
              onToggleExpand={(id) =>
                setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))
              }
              onToggleDone={(spotId) =>
                updateActiveTrip((t) => ({
                  ...t,
                  days: t.days.map((d) =>
                    d.id === activeDay?.id
                      ? {
                          ...d,
                          spots: d.spots.map((s) =>
                            s.id === spotId ? { ...s, done: !s.done } : s
                          ),
                        }
                      : d
                  ),
                }))
              }
              onEditSpot={(spot) =>
                setSpotModal({ open: true, editing: spot, defaultTargetId: activeDay?.id })
              }
              onDeleteSpot={handleDeleteSpot}
              onMoveSpot={handleReorderSpot}
            />
              </>
            )}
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
                className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-xs font-bold transition-colors ${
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
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 max-w-sm w-[92%] px-4 py-2.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-semibold text-center shadow-xl">
          {toast}
        </div>
      )}

      {/* Spot Add/Edit Modal */}
      {spotModal.open && activeDay && (
        <SpotModal
          initial={spotModal.editing}
          days={activeTrip.days}
          currentDayId={spotModal.defaultTargetId || activeDay.id}
          currencySymbol={sym}
          destinationHint={activeTrip.destination || activeTrip.title}
          onClose={() => setSpotModal({ open: false, editing: null })}
          onSave={handleSaveSpot}
          onDelete={spotModal.editing ? handleDeleteSpot : undefined}
        />
      )}

      {/* Reels / YouTube AI Import Modal */}
      {reelOpen && (
        <ReelImportModal
          trip={activeTrip}
          activeDayId={activeDay?.id || ''}
          onAddSpots={handleAddExtractedSpots}
          onConfigSaved={handleReelConfigSaved}
          onClose={() => setReelOpen(false)}
          onToast={showToast}
        />
      )}

      {/* Share & Export Modal */}
      {shareOpen && (
        <ShareModal
          trip={activeTrip}
          activeDayId={activeDay?.id || ''}
          state={state}
          activeShareKey={sharedKey}
          onShareKeyCreated={(k) => setSharedKey(k)}
          onImportJson={handleImportJson}
          onClose={() => setShareOpen(false)}
          onToast={showToast}
        />
      )}

      {/* Vault & Trips Switcher Modal */}
      {vaultState.open && (
        <VaultTripsModal
          state={state}
          passcode={passcode}
          fingerprintBadge={fingerprintBadge}
          syncStatus={syncStatus}
          initialEditingTripId={vaultState.editTripId}
          onConnectPasscode={handleConnectPasscode}
          onDisconnectPasscode={handleDisconnectPasscode}
          onSelectTrip={(id) => commitState((prev) => ({ ...prev, activeTripId: id }))}
          onUpdateTripMeta={(tripId, patch) => {
            commitState((prev) => {
              const now = Date.now();
              return {
                ...prev,
                updatedAt: now,
                trips: prev.trips.map((t) =>
                  t.id === tripId
                    ? {
                        ...t,
                        title: patch.title,
                        destination: patch.destination,
                        startDate: patch.startDate,
                        endDate: patch.endDate,
                        currency: patch.currency,
                        exchangeRateToTwd:
                          patch.currency !== t.currency
                            ? CURRENCY_META[patch.currency].defaultToTwd
                            : t.exchangeRateToTwd,
                        updatedAt: now,
                      }
                    : t
                ),
              };
            });
            showToast('✅ 已更新行程名稱與設定！');
          }}
          onCreateTrip={(title, dest, start, daysCount, currency) => {
            const created = createBlankTrip(title, dest, start, daysCount, currency);
            commitState((prev) => ({
              ...prev,
              trips: [created, ...prev.trips],
              activeTripId: created.id,
              updatedAt: Date.now(),
            }));
            setTagFilter('all');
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
          onClose={() => setVaultState({ open: false, editTripId: null })}
        />
      )}
    </div>
  );
}
