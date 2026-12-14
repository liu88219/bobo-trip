import React, { useMemo, useState } from 'react';
import {
  X,
  MapPin,
  Search,
  Trash2,
  Link2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { CATEGORY_STYLE, SpotCategory, SpotItem, SpotTag, TripDay } from '../types/trip';
import { geocodePlaceNominatim, parseCoordsFromUrl } from '../utils/tripUtils';
import {
  enrichOsmPlace,
  PlaceAutoFillResult,
  searchCuratedBusanPlaces,
  smartSearchPlaces,
} from '../services/placeAutoFill';

const CATEGORIES: SpotCategory[] = ['景點', '美食', '咖啡廳', '購物', '汗蒸幕', '住宿', '交通'];
const ALL_TAGS: SpotTag[] = ['必去', '需預約', 'VBP免費', '雨備', 'SES'];
const QUICK_CHIPS = ['太宗台', '札嘎其市場', 'The Bay 101', '古來思魚糕', 'Momos Coffee', '31cm海鮮麵'];
export const WISHLIST_TARGET_ID = '__wishlist__';

interface SpotModalProps {
  initial?: SpotItem | null;
  days: TripDay[];
  currentDayId: string;
  currencySymbol: string;
  destinationHint?: string;
  onClose: () => void;
  onSave: (spot: SpotItem, targetDayId: string) => void;
  onDelete?: (spotId: string) => void;
}

export const SpotModal: React.FC<SpotModalProps> = ({
  initial,
  days,
  currentDayId,
  currencySymbol,
  destinationHint = '',
  onClose,
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState(initial?.title || '');
  const [category, setCategory] = useState<SpotCategory>(initial?.category || '景點');
  const [targetDayId, setTargetDayId] = useState(currentDayId);
  const [fixedTime, setFixedTime] = useState(initial?.fixedTime || '');
  const [note, setNote] = useState(initial?.note || '');

  // Keyless Smart Auto-Fill Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [enrichingId, setEnrichingId] = useState<string | null>(null);
  const [liveResults, setLiveResults] = useState<PlaceAutoFillResult[]>([]);
  const [searchTouched, setSearchTouched] = useState(false);
  const [autoFilledMsg, setAutoFilledMsg] = useState('');

  // Instant 0ms local matches as user types
  const instantMatches = useMemo(() => {
    if (!searchQuery.trim() || liveResults.length > 0) return [];
    return searchCuratedBusanPlaces(searchQuery);
  }, [searchQuery, liveResults.length]);

  const displayedResults = liveResults.length > 0 ? liveResults : instantMatches;

  const hasAdvancedData = Boolean(
    initial &&
      (initial.localName ||
        initial.transport ||
        initial.address ||
        initial.lat !== undefined ||
        initial.cost ||
        initial.link ||
        (initial.tags && initial.tags.length > 0))
  );
  const [showAdvanced, setShowAdvanced] = useState<boolean>(hasAdvancedData);

  const [localName, setLocalName] = useState(initial?.localName || '');
  const [durationMins, setDurationMins] = useState(String(initial?.durationMins ?? 60));
  const [travelMinsAfter, setTravelMinsAfter] = useState(String(initial?.travelMinsAfter ?? 15));
  const [transport, setTransport] = useState(initial?.transport || '');
  const [address, setAddress] = useState(initial?.address || '');
  const [mapInput, setMapInput] = useState('');
  const [lat, setLat] = useState(initial?.lat !== undefined ? String(initial.lat) : '');
  const [lng, setLng] = useState(initial?.lng !== undefined ? String(initial.lng) : '');
  const [cost, setCost] = useState(initial?.cost ? String(initial.cost) : '');
  const [tags, setTags] = useState<SpotTag[]>(initial?.tags || []);
  const [link, setLink] = useState(initial?.link || '');
  const [geoMsg, setGeoMsg] = useState('');
  const [geoLoading, setGeoLoading] = useState(false);

  const isBusanTrip = /釜山|busan/i.test(destinationHint);

  const runSmartSearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? searchQuery).trim();
    if (!q) return;
    if (queryOverride !== undefined) setSearchQuery(queryOverride);
    setSearching(true);
    setSearchTouched(true);
    setAutoFilledMsg('');
    try {
      const results = await smartSearchPlaces(q, destinationHint);
      setLiveResults(results);
    } finally {
      setSearching(false);
    }
  };

  const applyCandidate = async (cand: PlaceAutoFillResult) => {
    setEnrichingId(cand.id);
    const enriched = await enrichOsmPlace(cand);
    setEnrichingId(null);

    setTitle(enriched.title);
    setCategory(enriched.category);
    if (enriched.localName) setLocalName(enriched.localName);
    if (enriched.transport) setTransport(enriched.transport);
    if (enriched.address) setAddress(enriched.address);
    if (typeof enriched.lat === 'number') setLat(String(enriched.lat));
    if (typeof enriched.lng === 'number') setLng(String(enriched.lng));
    setDurationMins(String(enriched.durationMins || 60));
    if (enriched.cost) setCost(String(enriched.cost));
    if (enriched.tags.length > 0) setTags(enriched.tags);
    if (enriched.note) setNote(enriched.note);
    if (enriched.link) setLink(enriched.link);

    setLiveResults([]);
    setSearchQuery('');
    setSearchTouched(false);
    setAutoFilledMsg(
      `已自動填好「${enriched.title}」的${[
        enriched.localName ? '當地店名' : '',
        enriched.address ? '地址' : '',
        typeof enriched.lat === 'number' ? '地圖座標' : '',
        enriched.transport ? '交通' : '',
        enriched.note ? '攻略' : '',
      ]
        .filter(Boolean)
        .join('・')}！確認放哪一天就可直接按「加入行程」`
    );
  };

  const toggleTag = (t: SpotTag) => {
    setTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const handleParseMapUrl = () => {
    const parsed = parseCoordsFromUrl(mapInput);
    if (parsed) {
      setLat(String(parsed.lat));
      setLng(String(parsed.lng));
      setGeoMsg(`✅ 已擷取座標：${parsed.lat}, ${parsed.lng}`);
      if (!link && mapInput.startsWith('http')) setLink(mapInput.trim());
    } else {
      setGeoMsg('⚠️ 找不到 @緯度,經度，可改點「搜尋地址定位」');
    }
  };

  const handleGeocode = async () => {
    const q = (localName || address || title).trim();
    if (!q) {
      setGeoMsg('請先填入地點名稱或地址');
      return;
    }
    setGeoLoading(true);
    setGeoMsg('🔎 正在搜尋 OpenStreetMap 座標…');
    const res = await geocodePlaceNominatim(q);
    setGeoLoading(false);
    if (res) {
      setLat(String(res.lat));
      setLng(String(res.lng));
      if (!address) setAddress(res.displayName);
      setGeoMsg(`✅ 定位成功：${res.lat}, ${res.lng}`);
    } else {
      setGeoMsg('查無結果，可改貼 Google Maps 網址或韓文／英文店名再試');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const latNum = lat.trim() ? parseFloat(lat) : undefined;
    const lngNum = lng.trim() ? parseFloat(lng) : undefined;
    const spot: SpotItem = {
      id:
        initial?.id ||
        `spot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      title: title.trim(),
      localName: localName.trim() || undefined,
      category,
      durationMins: Math.max(5, parseInt(durationMins, 10) || 60),
      travelMinsAfter: Math.max(0, parseInt(travelMinsAfter, 10) || 0),
      fixedTime: fixedTime.trim() || undefined,
      transport: transport.trim() || undefined,
      address: address.trim() || undefined,
      lat: typeof latNum === 'number' && !Number.isNaN(latNum) ? latNum : undefined,
      lng: typeof lngNum === 'number' && !Number.isNaN(lngNum) ? lngNum : undefined,
      cost: cost.trim() ? Math.max(0, parseFloat(cost) || 0) : 0,
      tags,
      note: note.trim() || undefined,
      link: link.trim() || undefined,
      done: initial?.done || false,
    };
    onSave(spot, targetDayId);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#2D251E]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden">
      <form
        onSubmit={handleSubmit}
        className="sheet-enter w-full sm:max-w-lg max-h-[90dvh] flex flex-col bg-[#FAF8F3] rounded-t-[1.75rem] sm:rounded-[1.75rem] border border-[#DDD7C9] shadow-2xl overflow-hidden"
      >
        {/* Sticky Header */}
        <div className="px-5 py-4 border-b border-[#EFECE4] flex items-center justify-between shrink-0 bg-[#FAF8F3]">
          <h2 className="text-base font-bold text-[#2D251E]">
            {initial ? '✏️ 編輯行程點' : '✨ 找地點自動新增（免自己填表！）'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#EFECE4] flex items-center justify-center text-[#5C5044]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 space-y-4">
          {/* KEYLESS SMART AUTO-FILL SEARCH BOX */}
          {!initial && (
            <div className="rounded-2xl bg-[#F6EFE0] border border-[#E6BC52]/80 p-3.5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#3F2E0C]">
                <Sparkles className="w-3.5 h-3.5 text-[#B57B1B]" />
                <span>只打店名／景點名，免金鑰自動幫妳查韓文名・地址・座標・地鐵！</span>
              </div>
              <div className="flex gap-1.5">
                <input
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setLiveResults([]);
                    setSearchTouched(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      runSmartSearch();
                    }
                  }}
                  placeholder="輸入店名或景點（例：太宗台、古來思魚糕、Momos）"
                  className="input-cream py-2 text-[14px] flex-1 min-w-0 bg-[#FFFEFA]"
                />
                <button
                  type="button"
                  disabled={searching || !searchQuery.trim()}
                  onClick={() => runSmartSearch()}
                  className="px-3.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-bold inline-flex items-center gap-1 shrink-0 disabled:opacity-45"
                >
                  {searching ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>自動查</span>
                </button>
              </div>

              {/* Popular quick-try chips for Busan */}
              {isBusanTrip && displayedResults.length === 0 && !searching && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                  <span className="text-[11px] font-semibold text-[#8E653D] shrink-0">
                    點點試查：
                  </span>
                  {QUICK_CHIPS.map((chip) => (
                    <button
                      type="button"
                      key={chip}
                      onClick={() => runSmartSearch(chip)}
                      className="px-2.5 py-1 rounded-full bg-[#FAF8F3] border border-[#E6BC52]/70 text-[11.5px] font-semibold text-[#59400A] whitespace-nowrap"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}

              {/* Search Candidate Results */}
              {displayedResults.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold text-[#7A6E61]">
                    點選下方任一筆，立即自動帶入全部資料：
                  </div>
                  {displayedResults.map((cand) => {
                    const cat = CATEGORY_STYLE[cand.category];
                    const busy = enrichingId === cand.id;
                    return (
                      <button
                        type="button"
                        key={cand.id}
                        disabled={Boolean(enrichingId)}
                        onClick={() => applyCandidate(cand)}
                        className="w-full text-left p-2.5 rounded-xl bg-[#FAF8F3] border border-[#DDD7C9] hover:border-[#C48E63] transition-colors flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs">{cat.emoji}</span>
                            <span className="text-[13.5px] font-bold text-[#2D251E]">
                              {cand.title}
                            </span>
                            {cand.source === 'curated' && (
                              <span className="px-1.5 py-0.2 rounded-full bg-[#F2CA62]/50 text-[#59400A] text-[10px] font-bold">
                                釜山精選
                              </span>
                            )}
                          </div>
                          {cand.localName && (
                            <div className="text-[11.5px] font-medium text-[#7A6E61] truncate">
                              {cand.localName}
                            </div>
                          )}
                          <div className="text-[11.5px] text-[#8A7E70] truncate mt-0.5">
                            📍 {cand.address || cand.transport || '已含精準地圖座標'}
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-[#F2CA62] text-[#3F2E0C] text-[11px] font-bold shrink-0 self-center">
                          {busy ? '帶入中…' : '套用'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {searchTouched && !searching && displayedResults.length === 0 && (
                <div className="text-xs text-[#7A6E61] leading-relaxed">
                  查不到這筆店名喔！可試試改輸入<strong>韓文／英文店名</strong>，或直接在下方輸入名稱手動加入。
                </div>
              )}
            </div>
          )}

          {autoFilledMsg && (
            <div className="p-3 rounded-2xl bg-[#2DB400]/10 border border-[#2DB400]/30 text-xs font-semibold text-[#1B6E00] flex items-start gap-2 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{autoFilledMsg}</span>
            </div>
          )}

          {/* 1. Spot Title */}
          <div className="min-w-0">
            <label className="label-cream">景點／餐廳名稱 *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="上面查不到也可以直接打名字…"
              className="input-cream min-w-0 text-[15px]"
            />
          </div>

          {/* 2. Day + Optional Fixed Time */}
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="label-cream">存放位置</label>
              <select
                value={targetDayId}
                onChange={(e) => setTargetDayId(e.target.value)}
                className="input-cream min-w-0 text-[13.5px]"
              >
                <option value={WISHLIST_TARGET_ID}>📌 先放「想去清單」（之後再排）</option>
                {days.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <div className="flex items-center justify-between mb-1">
                <label className="text-[12.5px] font-semibold text-[#7A6E61]">
                  時間（選填）
                </label>
                {fixedTime && (
                  <button
                    type="button"
                    onClick={() => setFixedTime('')}
                    className="text-[11px] font-semibold text-[#C48E63] underline"
                  >
                    改自動
                  </button>
                )}
              </div>
              <input
                type="time"
                value={fixedTime}
                onChange={(e) => setFixedTime(e.target.value)}
                className="input-cream min-w-0 text-[13.5px] appearance-none"
              />
            </div>
          </div>

          {/* 3. Category Pills */}
          <div>
            <label className="label-cream">分類</label>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setCategory(c)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    category === c
                      ? 'bg-[#2D251E] text-[#FAF8F3] border-[#2D251E]'
                      : 'bg-[#F1EEE7] text-[#5C5044] border-[#DDD7C9]'
                  }`}
                >
                  {CATEGORY_STYLE[c].emoji} {c}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Quick Note */}
          <div className="min-w-0">
            <label className="label-cream">備註／攻略（選填）</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="自動查到的攻略會填在這裡，也可自由補充…"
              className="input-cream min-w-0 text-[14px]"
            />
          </div>

          {/* Collapsible Advanced Options */}
          <div className="border-t border-[#EFECE4] pt-3">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full py-2.5 px-3.5 rounded-2xl bg-[#F1EEE7] border border-[#E5DFD2] flex items-center justify-between text-xs font-semibold text-[#5C5044]"
            >
              <span>
                ⚙️ 查看／微調詳細欄位（韓文名・交通・花費・座標
                {lat && lng ? ' ✓已定位' : ''}）
              </span>
              {showAdvanced ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>

            {showAdvanced && (
              <div className="mt-3 space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="label-cream">預計停留（分鐘）</label>
                    <input
                      type="number"
                      min={5}
                      step={5}
                      value={durationMins}
                      onChange={(e) => setDurationMins(e.target.value)}
                      className="input-cream py-2 text-xs min-w-0"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="label-cream">移動下站（分鐘）</label>
                    <input
                      type="number"
                      min={0}
                      step={5}
                      value={travelMinsAfter}
                      onChange={(e) => setTravelMinsAfter(e.target.value)}
                      className="input-cream py-2 text-xs min-w-0"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="label-cream">交通方式／地鐵出口</label>
                    <input
                      value={transport}
                      onChange={(e) => setTransport(e.target.value)}
                      placeholder="例：2號線中洞站 7號出口"
                      className="input-cream py-2 text-xs min-w-0"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="label-cream">預估花費（{currencySymbol}）</label>
                    <input
                      type="number"
                      min={0}
                      value={cost}
                      onChange={(e) => setCost(e.target.value)}
                      placeholder="0"
                      className="input-cream py-2 text-xs min-w-0"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="label-cream">當地店名（韓文／日文，給 Naver 用）</label>
                    <input
                      value={localName}
                      onChange={(e) => setLocalName(e.target.value)}
                      placeholder="例：힐스파"
                      className="input-cream py-2 text-xs min-w-0"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="label-cream">參考連結（IG / 官網 / 預約頁）</label>
                    <input
                      value={link}
                      onChange={(e) => setLink(e.target.value)}
                      placeholder="https://..."
                      className="input-cream py-2 text-xs min-w-0"
                    />
                  </div>
                </div>

                <div>
                  <label className="label-cream">標記標籤</label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_TAGS.map((t) => (
                      <button
                        type="button"
                        key={t}
                        onClick={() => toggleTag(t)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                          tags.includes(t)
                            ? 'bg-[#F2CA62] text-[#3F2E0C] border-[#E6BC52]'
                            : 'bg-[#F1EEE7] text-[#5C5044] border-[#DDD7C9]'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="doodle-card-soft p-3 space-y-2">
                  <div className="text-xs font-bold text-[#2D251E] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#C48E63] shrink-0" />
                    <span>地圖定位（填了就會顯示在奶油地圖）</span>
                  </div>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="地址（選填）"
                    className="input-cream py-2 text-xs min-w-0"
                  />
                  <input
                    value={mapInput}
                    onChange={(e) => setMapInput(e.target.value)}
                    placeholder="貼上 Google Maps 網址自動抓座標…"
                    className="input-cream py-2 text-xs min-w-0"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleParseMapUrl}
                      className="py-2 px-3 rounded-xl bg-[#2D251E] text-[#FAF8F3] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      擷取網址座標
                    </button>
                    <button
                      type="button"
                      disabled={geoLoading}
                      onClick={handleGeocode}
                      className="py-2 px-3 rounded-xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <Search className="w-3.5 h-3.5 shrink-0" />
                      {geoLoading ? '搜尋中…' : '搜尋地址定位'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={lat}
                      onChange={(e) => setLat(e.target.value)}
                      placeholder="緯度 (例 35.1585)"
                      className="input-cream py-1.5 text-xs min-w-0"
                    />
                    <input
                      value={lng}
                      onChange={(e) => setLng(e.target.value)}
                      placeholder="經度 (例 129.1753)"
                      className="input-cream py-1.5 text-xs min-w-0"
                    />
                  </div>
                  {geoMsg && <div className="text-xs font-semibold text-[#5C5044]">{geoMsg}</div>}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 border-t border-[#EFECE4] bg-[#FAF8F3] flex items-center justify-between gap-2 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          {initial && onDelete ? (
            <button
              type="button"
              onClick={() => onDelete(initial.id)}
              className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-2xl bg-[#C83D33]/12 text-[#C83D33] text-xs font-bold shrink-0"
            >
              <Trash2 className="w-4 h-4" />
              刪除
            </button>
          ) : (
            <div />
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-2xl bg-[#EFECE4] text-[#5C5044] text-xs font-bold"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-bold doodle-btn"
            >
              {initial ? '儲存變更' : '加入行程'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
