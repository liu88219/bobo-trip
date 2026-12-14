import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Copy,
  Download,
  Upload,
  Eye,
  EyeOff,
  Cloud,
  History,
  Plus,
  Trash2,
  Calendar,
  Share2,
  Image as ImageIcon,
  Edit3,
} from 'lucide-react';
import { BoboTripState, CURRENCY_META, CurrencyCode, TripPlan } from '../types/trip';
import {
  buildShortShareUrl,
  loadLocalSnapshots,
  LocalHistorySnapshot,
  publishSharedTrip,
} from '../services/cloudSync';
import { buildIcsCalendar, formatLineTextItinerary } from '../utils/tripUtils';
import { renderStyle3AgendaPoster } from '../utils/agendaPoster';

interface ShareModalProps {
  trip: TripPlan;
  activeDayId: string;
  state: BoboTripState;
  activeShareKey?: string;
  onShareKeyCreated: (key: string) => void;
  onImportJson: (jsonText: string) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

type ShareLinkMode = 'agenda-ro' | 'coedit' | 'full-ro';

export const ShareModal: React.FC<ShareModalProps> = ({
  trip,
  activeDayId,
  state,
  activeShareKey,
  onShareKeyCreated,
  onImportJson,
  onClose,
  onToast,
}) => {
  const [shareKey, setShareKey] = useState(activeShareKey || '');
  const [publishing, setPublishing] = useState(false);
  const [linkMode, setLinkMode] = useState<ShareLinkMode>('agenda-ro');
  const [qrDataUrl, setQrDataUrl] = useState('');

  // Style 3 Companion PNG Poster state
  const [posterScope, setPosterScope] = useState<'all' | 'day'>('all');
  const [posterUrl, setPosterUrl] = useState<string>('');
  const [posterLoading, setPosterLoading] = useState(false);

  const shareUrl = shareKey
    ? buildShortShareUrl(
        shareKey,
        linkMode !== 'coedit',
        linkMode === 'agenda-ro'
      )
    : '';

  useEffect(() => {
    if (!shareUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(shareUrl, {
      width: 200,
      margin: 1,
      color: { dark: '#2D251E', light: '#FAF8F3' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [shareUrl]);

  const handleGeneratePoster = async (scopeOverride?: 'all' | 'day') => {
    const scope = scopeOverride ?? posterScope;
    setPosterScope(scope);
    setPosterLoading(true);
    try {
      const url = await renderStyle3AgendaPoster(trip, {
        singleDayId: scope === 'day' ? activeDayId : undefined,
        includeBackup: false,
      });
      setPosterUrl(url);
      onToast('🖼️ 已產出高畫質「③ 極速清單」行程圖卡！');
    } catch {
      onToast('⚠️ 圖片產出失敗，請再試一次');
    } finally {
      setPosterLoading(false);
    }
  };

  const handleDownloadPoster = () => {
    if (!posterUrl) return;
    const a = document.createElement('a');
    a.href = posterUrl;
    a.download = `bobotrip-${trip.id}-${posterScope === 'day' ? activeDayId : 'all'}.png`;
    a.click();
    onToast('📥 已下載行程圖卡 PNG！');
  };

  const handleNativeSharePoster = async () => {
    if (!posterUrl) return;
    try {
      const res = await fetch(posterUrl);
      const blob = await res.blob();
      const file = new File([blob], `bobotrip-${trip.id}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: trip.title,
          text: `${trip.title}（${trip.startDate}～${trip.endDate}）行程總覽`,
          files: [file],
        });
        return;
      }
      handleDownloadPoster();
    } catch {
      handleDownloadPoster();
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    const res = await publishSharedTrip(trip, shareKey || undefined);
    setPublishing(false);
    if (res.ok) {
      setShareKey(res.shareKey);
      onShareKeyCreated(res.shareKey);
      onToast('☁️ 已同步並產生旅伴分享短連結！');
    } else {
      onToast('⚠️ 雲端暫時無法寫入，請稍後重試或先匯出圖卡／.json 備份');
    }
  };

  const handleCopy = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(msg);
    } catch {
      onToast('⚠️ 請手動選取複製');
    }
  };

  const handleDownloadIcs = () => {
    const ics = buildIcsCalendar(trip);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${trip.id}.ics`;
    a.click();
    URL.revokeObjectURL(a.href);
    onToast('📅 已下載 .ics 行事曆檔！');
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bobotrip-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    onToast('💾 已下載完整 .json 備份檔！');
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onImportJson(String(reader.result || ''));
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#2D251E]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="sheet-enter w-full sm:max-w-md max-h-[90dvh] flex flex-col bg-[#FAF8F3] rounded-t-[1.75rem] sm:rounded-[1.75rem] border border-[#DDD7C9] shadow-2xl overflow-hidden">
        {/* Sticky Header */}
        <div className="px-5 py-4 border-b border-[#EFECE4] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5 text-base font-bold">
            <Share2 className="w-4 h-4 text-[#C48E63]" />
            <span>分享給旅伴 ＆ 匯出備份</span>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#EFECE4] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 space-y-4">
          {/* SECTION 1: Style ③ Companion PNG Poster Generator */}
          <div className="doodle-card-soft p-3.5 space-y-2.5 border-[#E6BC52]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#2D251E]">
                <ImageIcon className="w-4 h-4 text-[#C48E63]" />
                <span>🖼️ 匯出「③ 極速清單」行程圖卡（傳 LINE 超好讀）</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleGeneratePoster('all')}
                className={`py-2 rounded-xl border transition-colors ${
                  posterUrl && posterScope === 'all'
                    ? 'bg-[#2D251E] text-[#FAF8F3] border-[#2D251E]'
                    : 'bg-[#FAF8F3] text-[#2D251E] border-[#DDD7C9]'
                }`}
              >
                {posterLoading && posterScope === 'all'
                  ? '產圖中…'
                  : '✨ 產出整趟總覽長圖'}
              </button>
              <button
                type="button"
                onClick={() => handleGeneratePoster('day')}
                className={`py-2 rounded-xl border transition-colors ${
                  posterUrl && posterScope === 'day'
                    ? 'bg-[#2D251E] text-[#FAF8F3] border-[#2D251E]'
                    : 'bg-[#FAF8F3] text-[#2D251E] border-[#DDD7C9]'
                }`}
              >
                {posterLoading && posterScope === 'day'
                  ? '產圖中…'
                  : '📄 只產這一天圖卡'}
              </button>
            </div>

            {posterUrl && (
              <div className="space-y-2 pt-1">
                <div className="rounded-2xl overflow-hidden border border-[#DDD7C9] bg-[#ECE8DF] max-h-64 overflow-y-auto">
                  <img src={posterUrl} alt="行程總覽圖卡" className="w-full block" />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                  <button
                    type="button"
                    onClick={handleNativeSharePoster}
                    className="py-2.5 rounded-xl bg-[#F2CA62] text-[#3F2E0C] flex items-center justify-center gap-1 doodle-btn"
                  >
                    <Share2 className="w-3.5 h-3.5" /> 直接傳 LINE / IG
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPoster}
                    className="py-2.5 rounded-xl bg-[#2D251E] text-[#FAF8F3] flex items-center justify-center gap-1 doodle-btn"
                  >
                    <Download className="w-3.5 h-3.5" /> 存 PNG 圖片
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* SECTION 2: Cloud Short Share Link */}
          <div className="doodle-card-soft p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-[#2D251E]">
              🔗 旅伴雲端短連結（LINE / IG 不截斷）
            </div>
            <div className="grid grid-cols-3 gap-1 text-[11.5px] font-semibold">
              <button
                type="button"
                onClick={() => setLinkMode('agenda-ro')}
                className={`py-1.5 px-1.5 rounded-xl border ${
                  linkMode === 'agenda-ro'
                    ? 'bg-[#2D251E] text-[#FAF8F3] border-[#2D251E]'
                    : 'bg-[#FAF8F3] text-[#5C5044] border-[#DDD7C9]'
                }`}
              >
                ③ 極速清單(唯讀)
              </button>
              <button
                type="button"
                onClick={() => setLinkMode('coedit')}
                className={`py-1.5 px-1.5 rounded-xl border ${
                  linkMode === 'coedit'
                    ? 'bg-[#2D251E] text-[#FAF8F3] border-[#2D251E]'
                    : 'bg-[#FAF8F3] text-[#5C5044] border-[#DDD7C9]'
                }`}
              >
                ✏️ 旅伴共編
              </button>
              <button
                type="button"
                onClick={() => setLinkMode('full-ro')}
                className={`py-1.5 px-1.5 rounded-xl border ${
                  linkMode === 'full-ro'
                    ? 'bg-[#2D251E] text-[#FAF8F3] border-[#2D251E]'
                    : 'bg-[#FAF8F3] text-[#5C5044] border-[#DDD7C9]'
                }`}
              >
                ① 時間軸(唯讀)
              </button>
            </div>
            <p className="text-[11.5px] text-[#7A6E61] leading-relaxed">
              {linkMode === 'agenda-ro'
                ? '✨ 推薦給旅伴！點開直接是一屏看完整天的「③ 極速清單」，點任一站從下方滑出大字攻略與導航。'
                : linkMode === 'coedit'
                  ? '✏️ 旅伴點開可一起增減景點、拖曳排序並即時同步。'
                  : '👀 唯讀檢視「① 左時間軸」完整畫面，不可修改。'}
            </p>

            <button
              disabled={publishing}
              onClick={handlePublish}
              className="w-full py-2.5 rounded-2xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-bold doodle-btn"
            >
              {publishing
                ? '⏳ 正在同步最新行程至永久雲端…'
                : shareKey
                  ? '🔄 更新雲端分享內容'
                  : '✨ 產生旅伴分享短連結 ＆ QR Code'}
            </button>

            {shareUrl && (
              <div className="space-y-2 pt-1">
                <div className="flex gap-1.5">
                  <input
                    readOnly
                    value={shareUrl}
                    className="input-cream py-2 text-xs font-mono flex-1 min-w-0"
                  />
                  <button
                    onClick={() =>
                      handleCopy(
                        shareUrl,
                        linkMode === 'agenda-ro'
                          ? '✅ 已複製「③ 極速清單」旅伴唯讀短連結！'
                          : linkMode === 'coedit'
                            ? '✅ 已複製旅伴共編短連結！'
                            : '✅ 已複製唯讀分享連結！'
                      )
                    }
                    className="px-3 rounded-xl bg-[#2D251E] text-[#FAF8F3] text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" /> 複製
                  </button>
                </div>
                {qrDataUrl && (
                  <div className="flex justify-center pt-1">
                    <img
                      src={qrDataUrl}
                      alt="QR Code"
                      className="w-36 h-36 rounded-2xl border border-[#DDD7C9] p-1.5 bg-[#FAF8F3]"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* SECTION 3: Export & Backup Actions */}
          <div className="grid grid-cols-2 gap-2 text-xs font-bold">
            <button
              onClick={() =>
                handleCopy(formatLineTextItinerary(trip), '📋 已複製 LINE 排版純文字行程表！')
              }
              className="py-2.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] flex items-center justify-center gap-1.5 doodle-btn"
            >
              <Copy className="w-3.5 h-3.5" /> 複製 LINE 文字版
            </button>
            <button
              onClick={handleDownloadIcs}
              className="py-2.5 rounded-2xl bg-[#EFECE4] border border-[#DDD7C9] text-[#2D251E] flex items-center justify-center gap-1.5 doodle-btn"
            >
              <Calendar className="w-3.5 h-3.5 text-[#C48E63]" /> 匯出 .ics 行事曆
            </button>
            <button
              onClick={handleDownloadJson}
              className="py-2.5 rounded-2xl bg-[#EFECE4] border border-[#DDD7C9] text-[#2D251E] flex items-center justify-center gap-1.5 doodle-btn"
            >
              <Download className="w-3.5 h-3.5 text-[#C48E63]" /> 下載 .json 備份
            </button>
            <label className="py-2.5 rounded-2xl bg-[#EFECE4] border border-[#DDD7C9] text-[#2D251E] flex items-center justify-center gap-1.5 doodle-btn cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#C48E63]" /> 匯入 .json 行程
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileImport}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};

interface VaultTripsModalProps {
  state: BoboTripState;
  passcode: string;
  fingerprintBadge: string;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'pending';
  initialEditingTripId?: string | null;
  onConnectPasscode: (pass: string) => Promise<void>;
  onDisconnectPasscode: () => void;
  onSelectTrip: (tripId: string) => void;
  onUpdateTripMeta: (
    tripId: string,
    patch: {
      title: string;
      destination: string;
      startDate: string;
      endDate: string;
      currency: CurrencyCode;
    }
  ) => void;
  onCreateTrip: (
    title: string,
    dest: string,
    startDate: string,
    days: number,
    currency: CurrencyCode
  ) => void;
  onDeleteTrip: (tripId: string) => void;
  onRestoreSnapshot: (stateJson: string) => void;
  onClose: () => void;
}

export const VaultTripsModal: React.FC<VaultTripsModalProps> = ({
  state,
  passcode,
  fingerprintBadge,
  syncStatus,
  initialEditingTripId = null,
  onConnectPasscode,
  onDisconnectPasscode,
  onSelectTrip,
  onUpdateTripMeta,
  onCreateTrip,
  onDeleteTrip,
  onRestoreSnapshot,
  onClose,
}) => {
  const [passInput, setPassInput] = useState(passcode);
  const [showPass, setShowPass] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [snapshots, setSnapshots] = useState<LocalHistorySnapshot[]>([]);
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [modalTab, setModalTab] = useState<'trips' | 'sync'>('trips');
  const [showNewForm, setShowNewForm] = useState(false);

  // Edit existing trip meta state
  const initTrip = initialEditingTripId
    ? state.trips.find((t) => t.id === initialEditingTripId) || null
    : null;
  const [editingTripId, setEditingTripId] = useState<string | null>(initTrip?.id || null);
  const [editTitle, setEditTitle] = useState(initTrip?.title || '');
  const [editDest, setEditDest] = useState(initTrip?.destination || '');
  const [editStart, setEditStart] = useState(initTrip?.startDate || '');
  const [editEnd, setEditEnd] = useState(initTrip?.endDate || '');
  const [editCurrency, setEditCurrency] = useState<CurrencyCode>(initTrip?.currency || 'KRW');

  const startEditTrip = (t: TripPlan) => {
    setShowNewForm(false);
    setEditingTripId(t.id);
    setEditTitle(t.title);
    setEditDest(t.destination);
    setEditStart(t.startDate);
    setEditEnd(t.endDate);
    setEditCurrency(t.currency);
  };

  const defaultStart = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  })();
  const [newTitle, setNewTitle] = useState('');
  const [newDest, setNewDest] = useState('');
  const [newStart, setNewStart] = useState(defaultStart);
  const [newDays, setNewDays] = useState('4');
  const [newCurrency, setNewCurrency] = useState<CurrencyCode>('KRW');

  useEffect(() => {
    loadLocalSnapshots().then(setSnapshots);
  }, []);

  const handleBind = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passInput.trim()) return;
    setConnecting(true);
    await onConnectPasscode(passInput.trim());
    setConnecting(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#2D251E]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="sheet-enter w-full sm:max-w-lg max-h-[90dvh] flex flex-col bg-[#FAF8F3] rounded-t-[1.75rem] sm:rounded-[1.75rem] border border-[#DDD7C9] shadow-2xl overflow-hidden">
        <div className="px-5 pt-4 pb-3 border-b border-[#EFECE4] space-y-3 shrink-0">
          <div className="flex items-center justify-between">
            <div className="text-base font-bold text-[#2D251E]">
              {modalTab === 'trips' ? '🧳 我的旅程列表' : '☁️ 雲端同步 ＆ 歷史救援'}
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-[#EFECE4] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#EFECE4] text-xs font-bold">
            <button
              type="button"
              onClick={() => setModalTab('trips')}
              className={`py-2 rounded-xl transition-colors ${
                modalTab === 'trips'
                  ? 'bg-[#2D251E] text-[#FAF8F3]'
                  : 'text-[#5C5044]'
              }`}
            >
              🧳 切換／新增旅程
            </button>
            <button
              type="button"
              onClick={() => setModalTab('sync')}
              className={`py-2 rounded-xl transition-colors flex items-center justify-center gap-1 ${
                modalTab === 'sync'
                  ? 'bg-[#2D251E] text-[#FAF8F3]'
                  : 'text-[#5C5044]'
              }`}
            >
              <span>☁️ 雲端同步</span>
              {fingerprintBadge && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#F2CA62] text-[#3F2E0C] text-[10px]">
                  已啟用
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 space-y-4">
          {modalTab === 'trips' && (
            <>
              {/* Inline Edit Trip Name & Dates Form */}
              {editingTripId && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!editTitle.trim()) return;
                    onUpdateTripMeta(editingTripId, {
                      title: editTitle.trim(),
                      destination: editDest.trim(),
                      startDate: editStart,
                      endDate: editEnd,
                      currency: editCurrency,
                    });
                    setEditingTripId(null);
                  }}
                  className="rounded-2xl bg-[#F6EFE0] border border-[#E6BC52] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#3F2E0C]">
                      ✏️ 編輯旅程名稱與基本資訊
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingTripId(null)}
                      className="text-xs font-semibold text-[#8A7E70]"
                    >
                      取消
                    </button>
                  </div>
                  <div className="min-w-0">
                    <label className="label-cream">旅程名稱 *</label>
                    <input
                      required
                      autoFocus
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="輸入新的行程名稱…"
                      className="input-cream py-2 text-sm min-w-0 bg-[#FFFEFA]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <label className="label-cream">目的地</label>
                      <input
                        value={editDest}
                        onChange={(e) => setEditDest(e.target.value)}
                        className="input-cream py-2 text-xs min-w-0 bg-[#FFFEFA]"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="label-cream">當地幣別</label>
                      <select
                        value={editCurrency}
                        onChange={(e) => setEditCurrency(e.target.value as CurrencyCode)}
                        className="input-cream py-2 text-xs min-w-0 bg-[#FFFEFA]"
                      >
                        {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((c) => (
                          <option key={c} value={c}>
                            {CURRENCY_META[c].name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <label className="label-cream">出發日期</label>
                      <input
                        type="date"
                        value={editStart}
                        onChange={(e) => setEditStart(e.target.value)}
                        className="input-cream py-2 text-xs min-w-0 bg-[#FFFEFA] appearance-none"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="label-cream">結束日期</label>
                      <input
                        type="date"
                        value={editEnd}
                        onChange={(e) => setEditEnd(e.target.value)}
                        className="input-cream py-2 text-xs min-w-0 bg-[#FFFEFA] appearance-none"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-bold doodle-btn"
                  >
                    儲存行程名稱與設定
                  </button>
                </form>
              )}

              <div className="space-y-2.5">
                {state.trips.map((t) => {
                  const active = t.id === state.activeTripId;
                  return (
                    <div
                      key={t.id}
                      className={`p-3.5 rounded-2xl border flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-[#F2CA62]/30 border-[#E6BC52]'
                          : 'bg-[#F1EEE7] border-[#DDD7C9]'
                      }`}
                    >
                      <button
                        onClick={() => {
                          onSelectTrip(t.id);
                          onClose();
                        }}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="text-[14.5px] font-bold text-[#2D251E] truncate">
                          {t.title}
                        </div>
                        <div className="text-xs text-[#6B5E51] mt-0.5 tabular-nums">
                          {t.startDate} ～ {t.endDate} · {t.days.filter((d) => !d.isBackup).length} 天 ·{' '}
                          {t.currency}
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditTrip(t)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FAF8F3] border border-[#DDD7C9] text-xs font-bold text-[#5C5044] hover:text-[#2D251E]"
                          title="修改行程名稱與日期"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> 改名
                        </button>
                        {state.trips.length > 1 && (
                          <button
                            onClick={() => onDeleteTrip(t.id)}
                            className="p-1.5 rounded-lg text-[#8A7E70] hover:text-[#C83D33]"
                            title="刪除此旅程"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {!showNewForm ? (
                <button
                  type="button"
                  onClick={() => setShowNewForm(true)}
                  className="w-full py-3 rounded-2xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-bold flex items-center justify-center gap-1.5 doodle-btn"
                >
                  <Plus className="w-4 h-4" /> 建立一趟全新旅程
                </button>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newTitle.trim()) return;
                    onCreateTrip(
                      newTitle,
                      newDest,
                      newStart,
                      parseInt(newDays, 10) || 4,
                      newCurrency
                    );
                    setNewTitle('');
                    setNewDest('');
                    setShowNewForm(false);
                    onClose();
                  }}
                  className="doodle-card-soft p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#2D251E]">✨ 新旅程資訊</span>
                    <button
                      type="button"
                      onClick={() => setShowNewForm(false)}
                      className="text-xs text-[#8A7E70]"
                    >
                      收合
                    </button>
                  </div>
                  <div className="min-w-0">
                    <label className="label-cream">旅程名稱 *</label>
                    <input
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="例：首爾五日遊 / 東京賞櫻"
                      className="input-cream py-2 text-xs min-w-0"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <label className="label-cream">目的地</label>
                      <input
                        value={newDest}
                        onChange={(e) => setNewDest(e.target.value)}
                        placeholder="例：韓國首爾"
                        className="input-cream py-2 text-xs min-w-0"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="label-cream">當地幣別</label>
                      <select
                        value={newCurrency}
                        onChange={(e) => setNewCurrency(e.target.value as CurrencyCode)}
                        className="input-cream py-2 text-xs min-w-0"
                      >
                        {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((c) => (
                          <option key={c} value={c}>
                            {CURRENCY_META[c].name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <label className="label-cream">出發日期</label>
                      <input
                        type="date"
                        value={newStart}
                        onChange={(e) => setNewStart(e.target.value)}
                        className="input-cream py-2 text-xs min-w-0 appearance-none"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="label-cream">天數</label>
                      <input
                        type="number"
                        min={1}
                        max={14}
                        value={newDays}
                        onChange={(e) => setNewDays(e.target.value)}
                        className="input-cream py-2 text-xs min-w-0"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-bold doodle-btn"
                  >
                    建立並切換
                  </button>
                </form>
              )}
            </>
          )}

          {modalTab === 'sync' && (
            <>
              <div className="doodle-card-soft p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Cloud className="w-4 h-4 text-[#C48E63]" />
                    <span>Safari ↔ iPhone 主畫面 加密同步</span>
                  </div>
                  {fingerprintBadge && (
                    <span className="px-2 py-0.5 rounded-full bg-[#F2CA62] text-[#3F2E0C] text-xs font-bold">
                      {fingerprintBadge}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#5C5044] leading-relaxed">
                  在 Safari 與「加入主畫面」輸入同一組自訂通行碼，即自動加密雙向同步（雙雲端永久備援＋自動容錯首字大小寫）。
                </p>

                <form onSubmit={handleBind} className="flex gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <input
                      type={showPass ? 'text' : 'password'}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={passInput}
                      onChange={(e) => setPassInput(e.target.value)}
                      placeholder="輸入妳的自訂通行碼…"
                      className="input-cream py-2 pr-9 text-xs min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A7E70]"
                      aria-label="顯示或隱藏通行碼"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={connecting}
                    className="px-3.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-bold shrink-0"
                  >
                    {connecting ? '對齊中…' : passcode ? '重新同步' : '啟用同步'}
                  </button>
                </form>

                {passcode && (
                  <div className="flex items-center justify-between text-xs pt-0.5">
                    <span className="font-semibold text-[#5C5044]">
                      狀態：
                      {syncStatus === 'synced'
                        ? '✅ 已與雲端對齊'
                        : syncStatus === 'syncing'
                          ? '🔄 同步中…'
                          : syncStatus === 'pending'
                            ? '🟠 待同步（已存本機保險箱）'
                            : '準備就緒'}
                    </span>
                    <button
                      onClick={onDisconnectPasscode}
                      className="text-[#C83D33] font-semibold underline"
                    >
                      解除綁定
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <button
                  onClick={() => setShowSnapshots((v) => !v)}
                  className="w-full py-2.5 rounded-xl bg-[#EFECE4] border border-[#DDD7C9] text-xs font-bold text-[#5C5044] flex items-center justify-center gap-1.5"
                >
                  <History className="w-3.5 h-3.5 text-[#C48E63]" />
                  🛟 本機歷史快照救援（{snapshots.length} 份）
                </button>
                {showSnapshots && (
                  <div className="space-y-1.5">
                    {snapshots.length === 0 ? (
                      <div className="text-xs text-center text-[#8A7E70] py-2">
                        尚未產生異動快照（每次編輯會自動保留最近 6 份）
                      </div>
                    ) : (
                      snapshots.map((sn) => (
                        <div
                          key={sn.id}
                          className="doodle-card-soft px-3 py-2 flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-semibold text-[#2D251E]">
                              {new Date(sn.savedAt).toLocaleString('zh-TW')}
                            </div>
                            <div className="text-[#8A7E70]">
                              {sn.tripCount} 趟旅程 · 共 {sn.spotCount} 個景點
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              onRestoreSnapshot(sn.stateJson);
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#F2CA62] text-[#3F2E0C] font-bold"
                          >
                            還原
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
