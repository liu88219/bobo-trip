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
} from 'lucide-react';
import { BoboTripState, TripPlan } from '../types/trip';
import {
  buildShortShareUrl,
  loadLocalSnapshots,
  LocalHistorySnapshot,
  publishSharedTrip,
} from '../services/cloudSync';
import { buildIcsCalendar, formatLineTextItinerary } from '../utils/tripUtils';

interface ShareModalProps {
  trip: TripPlan;
  state: BoboTripState;
  activeShareKey?: string;
  onShareKeyCreated: (key: string) => void;
  onImportJson: (jsonText: string) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  trip,
  state,
  activeShareKey,
  onShareKeyCreated,
  onImportJson,
  onClose,
  onToast,
}) => {
  const [shareKey, setShareKey] = useState(activeShareKey || '');
  const [publishing, setPublishing] = useState(false);
  const [readOnlyMode, setReadOnlyMode] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');

  const shareUrl = shareKey ? buildShortShareUrl(shareKey, readOnlyMode) : '';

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

  const handlePublish = async () => {
    setPublishing(true);
    const res = await publishSharedTrip(trip, shareKey || undefined);
    setPublishing(false);
    if (res.ok) {
      setShareKey(res.shareKey);
      onShareKeyCreated(res.shareKey);
      onToast('☁️ 已同步並產生精簡旅伴分享短連結！');
    } else {
      onToast('⚠️ 雲端暫時無法寫入，請稍後重試或先匯出 .json 備份');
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
    onToast('📅 已下載 .ics 行事曆檔，點開即可匯入 Apple / Google 行事曆！');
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
      <div className="sheet-enter w-full sm:max-w-md max-h-[90vh] overflow-y-auto bg-[#FAF8F3] rounded-t-[1.75rem] sm:rounded-[1.75rem] border border-[#DDD7C9] p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-base font-extrabold">
            <Share2 className="w-4 h-4 text-[#C48E63]" />
            <span>分享共編 ＆ 匯出備份</span>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#EFECE4] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cloud Short Share Link */}
        <div className="doodle-card-soft p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#2D251E]">
              🔗 旅伴雲端短連結（&lt;120 字，LINE/IG 不截斷）
            </span>
          </div>
          <div className="inline-flex rounded-full p-0.5 bg-[#FAF8F3] border border-[#DDD7C9] text-xs font-bold">
            <button
              onClick={() => setReadOnlyMode(false)}
              className={`px-3 py-1 rounded-full ${!readOnlyMode ? 'bg-[#2D251E] text-[#FAF8F3]' : 'text-[#5C5044]'}`}
            >
              ✏️ 旅伴可共編
            </button>
            <button
              onClick={() => setReadOnlyMode(true)}
              className={`px-3 py-1 rounded-full ${readOnlyMode ? 'bg-[#2D251E] text-[#FAF8F3]' : 'text-[#5C5044]'}`}
            >
              👀 唯讀行程表
            </button>
          </div>

          <button
            disabled={publishing}
            onClick={handlePublish}
            className="w-full py-2.5 rounded-2xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-extrabold doodle-btn"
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
                  className="input-cream py-2 text-xs font-mono flex-1"
                />
                <button
                  onClick={() =>
                    handleCopy(
                      shareUrl,
                      readOnlyMode ? '✅ 已複製唯讀分享連結！' : '✅ 已複製旅伴共編短連結！'
                    )
                  }
                  className="px-3 rounded-xl bg-[#2D251E] text-[#FAF8F3] text-xs font-bold inline-flex items-center gap-1"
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

        {/* Export actions */}
        <div className="grid grid-cols-2 gap-2 text-xs font-extrabold">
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
            <input type="file" accept=".json,application/json" onChange={handleFileImport} className="hidden" />
          </label>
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
  onConnectPasscode: (pass: string) => Promise<void>;
  onDisconnectPasscode: () => void;
  onSelectTrip: (tripId: string) => void;
  onCreateTrip: (title: string, dest: string, startDate: string, days: number) => void;
  onDeleteTrip: (tripId: string) => void;
  onRestoreSnapshot: (stateJson: string) => void;
  onClose: () => void;
}

export const VaultTripsModal: React.FC<VaultTripsModalProps> = ({
  state,
  passcode,
  fingerprintBadge,
  syncStatus,
  onConnectPasscode,
  onDisconnectPasscode,
  onSelectTrip,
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

  const [newTitle, setNewTitle] = useState('');
  const [newDest, setNewDest] = useState('');
  const [newStart, setNewStart] = useState('2027-04-01');
  const [newDays, setNewDays] = useState('4');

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
      <div className="sheet-enter w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-[#FAF8F3] rounded-t-[1.75rem] sm:rounded-[1.75rem] border border-[#DDD7C9] p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="text-base font-extrabold text-[#2D251E]">
            🧳 旅程切換 ＆ 雲端加密保險箱
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#EFECE4] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cloud Vault Section */}
        <div className="doodle-card-soft p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold">
              <Cloud className="w-4 h-4 text-[#C48E63]" />
              <span>Safari ↔ iPhone 主畫面 加密雲端同步</span>
            </div>
            {fingerprintBadge && (
              <span className="px-2 py-0.5 rounded-full bg-[#F2CA62] text-[#3F2E0C] text-xs font-extrabold">
                {fingerprintBadge}
              </span>
            )}
          </div>
          <p className="text-xs text-[#5C5044] leading-relaxed">
            在 Safari 與「加入主畫面」App 輸入同一組自訂通行碼，即自動以 SHA-256＋AES-GCM 加密同步（雙雲端永久備援＋自動偵測首字大小寫）。
          </p>

          <form onSubmit={handleBind} className="flex gap-1.5">
            <div className="relative flex-1">
              <input
                type={showPass ? 'text' : 'password'}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={passInput}
                onChange={(e) => setPassInput(e.target.value)}
                placeholder="輸入妳的自訂通行碼…"
                className="input-cream py-2 pr-9 text-xs"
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
              className="px-3.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-extrabold shrink-0"
            >
              {connecting ? '對齊中…' : passcode ? '重新同步' : '啟用同步'}
            </button>
          </form>

          {passcode && (
            <div className="flex items-center justify-between text-xs pt-0.5">
              <span className="font-bold text-[#5C5044]">
                狀態：
                {syncStatus === 'synced'
                  ? '✅ 已與雲端對齊'
                  : syncStatus === 'syncing'
                    ? '🔄 同步中…'
                    : syncStatus === 'pending'
                      ? '🟠 待同步（已存本機保險箱，恢復連線將自動重試）'
                      : '準備就緒'}
              </span>
              <button
                onClick={onDisconnectPasscode}
                className="text-[#C83D33] font-bold underline"
              >
                解除綁定
              </button>
            </div>
          )}
        </div>

        {/* Trips switcher */}
        <div className="space-y-2">
          <div className="text-xs font-extrabold text-[#8A7E70]">我的旅程列表</div>
          {state.trips.map((t) => {
            const active = t.id === state.activeTripId;
            return (
              <div
                key={t.id}
                className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                  active
                    ? 'bg-[#F2CA62]/30 border-[#E6BC52]'
                    : 'bg-[#EFECE4] border-[#DDD7C9]'
                }`}
              >
                <button
                  onClick={() => {
                    onSelectTrip(t.id);
                    onClose();
                  }}
                  className="text-left flex-1 min-w-0"
                >
                  <div className="text-sm font-extrabold text-[#2D251E] truncate">{t.title}</div>
                  <div className="text-xs text-[#5C5044]">
                    {t.startDate} ～ {t.endDate} · {t.days.filter((d) => !d.isBackup).length} 天
                  </div>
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
            );
          })}
        </div>

        {/* Create new trip */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newTitle.trim()) return;
            onCreateTrip(newTitle, newDest, newStart, parseInt(newDays, 10) || 4);
            setNewTitle('');
            setNewDest('');
            onClose();
          }}
          className="doodle-card-soft p-3.5 space-y-2"
        >
          <div className="text-xs font-extrabold text-[#2D251E] flex items-center gap-1">
            <Plus className="w-3.5 h-3.5 text-[#C48E63]" /> 新增一趟新旅程
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="旅程名稱（例：東京賞櫻）"
              className="input-cream py-2 text-xs"
            />
            <input
              value={newDest}
              onChange={(e) => setNewDest(e.target.value)}
              placeholder="地點（例：日本東京）"
              className="input-cream py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="date"
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
              className="input-cream py-2 text-xs col-span-2"
            />
            <input
              type="number"
              min={1}
              max={14}
              value={newDays}
              onChange={(e) => setNewDays(e.target.value)}
              placeholder="天數"
              className="input-cream py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2 rounded-xl bg-[#2D251E] text-[#FAF8F3] text-xs font-extrabold"
          >
            建立並切換到這趟旅程
          </button>
        </form>

        {/* Local Snapshot Recovery */}
        <div className="pt-1 border-t border-[#EFECE4]">
          <button
            onClick={() => setShowSnapshots((v) => !v)}
            className="w-full py-2 rounded-xl bg-[#EFECE4] border border-[#DDD7C9] text-xs font-extrabold text-[#5C5044] flex items-center justify-center gap-1.5"
          >
            <History className="w-3.5 h-3.5 text-[#C48E63]" />
            🛟 本機歷史快照救援（{snapshots.length} 份）
          </button>
          {showSnapshots && (
            <div className="mt-2 space-y-1.5">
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
                      <div className="font-bold text-[#2D251E]">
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
                      className="px-2.5 py-1 rounded-lg bg-[#F2CA62] text-[#3F2E0C] font-extrabold"
                    >
                      還原
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
