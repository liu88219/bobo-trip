import React, { useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Loader2,
  Plug,
  Settings2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { CATEGORY_STYLE, CURRENCY_META, SpotItem, TripPlan } from '../types/trip';
import {
  ExtractedSpotCandidate,
  extractSpotsFromReelOrText,
  finalizeCandidatesWithGeocode,
  loadReelConfig,
  ReelImporterConfig,
  saveReelConfig,
  testWorkerHealth,
} from '../services/reelImporter';
import { BOBO_REEL_WORKER_SOURCE } from '../data/workerCode';
import { WISHLIST_TARGET_ID } from './SpotModal';

interface ReelImportModalProps {
  trip: TripPlan;
  activeDayId: string;
  onAddSpots: (items: Array<{ targetDayId: string; spot: SpotItem }>) => void;
  onConfigSaved: (cfg: ReelImporterConfig) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const ReelImportModal: React.FC<ReelImportModalProps> = ({
  trip,
  onAddSpots,
  onConfigSaved,
  onClose,
  onToast,
}) => {
  const [config, setConfig] = useState<ReelImporterConfig>(() => loadReelConfig());
  const isIgReady = Boolean(config.workerUrl && config.apifyToken && config.geminiApiKey);
  const isYtReady = Boolean(config.geminiApiKey);

  const [tab, setTab] = useState<'import' | 'setup'>('import');
  const [inputText, setInputText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [summary, setSummary] = useState('');
  const [candidates, setCandidates] = useState<ExtractedSpotCandidate[]>([]);
  const [saving, setSaving] = useState(false);

  // Setup visibility & test state
  const [showGemini, setShowGemini] = useState(false);
  const [showApify, setShowApify] = useState(false);
  const [testingWorker, setTestingWorker] = useState(false);
  const [workerTestMsg, setWorkerTestMsg] = useState('');

  const [bulkDayId, setBulkDayId] = useState(WISHLIST_TARGET_ID);

  const selectedCount = candidates.filter((c) => c.selected).length;
  const sym = CURRENCY_META[trip.currency].symbol;

  const handlePasteClipboard = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) {
        setInputText(txt);
        setErrorMsg('');
        onToast('📋 已貼上剪貼簿內容！');
      }
    } catch {
      onToast('請直接在下方輸入框長按貼上');
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setCandidates([]);
    setSummary('');
    setAnalyzing(true);
    setStatusMsg('⏳ 準備解析中…');
    try {
      const res = await extractSpotsFromReelOrText({
        input: inputText,
        config,
        destinationHint: trip.destination || trip.title,
        currency: trip.currency,
        defaultDayId: bulkDayId,
        onStatus: setStatusMsg,
      });
      setSummary(res.summary);
      setCandidates(res.spots);
      if (res.spots.length === 0) {
        setErrorMsg('影片解析完成，但沒有辨識出明確的景點或店名喔！');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '解析失敗，請再試一次');
    } finally {
      setAnalyzing(false);
      setStatusMsg('');
    }
  };

  const handleConfirmAdd = async () => {
    const picked = candidates.filter((c) => c.selected);
    if (picked.length === 0) return;
    setSaving(true);
    setStatusMsg(`📍 正在為 ${picked.length} 個地點自動搜尋地圖座標…`);
    try {
      const finalized = await finalizeCandidatesWithGeocode(
        picked,
        trip.destination || '',
        (done, total) => setStatusMsg(`📍 自動地圖定位中 (${done} / ${total})…`)
      );
      onAddSpots(finalized);
      onClose();
    } finally {
      setSaving(false);
      setStatusMsg('');
    }
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    saveReelConfig(config);
    onConfigSaved(config);
    onToast('✅ 設定已安全儲存（若已啟用雲端同步，也會自動加密同步到手機主畫面）！');
  };

  const handleCopyWorkerCode = async () => {
    try {
      await navigator.clipboard.writeText(BOBO_REEL_WORKER_SOURCE);
      onToast('📋 已複製完整 Cloudflare Worker 程式碼！直接貼到 Edit Code 按 Deploy');
    } catch {
      onToast('⚠️ 複製失敗，請手動選取下方程式碼');
    }
  };

  const handleTestWorker = async () => {
    setTestingWorker(true);
    setWorkerTestMsg('');
    const res = await testWorkerHealth(config.workerUrl);
    setTestingWorker(false);
    setWorkerTestMsg(res.msg);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#2D251E]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden">
      <div className="sheet-enter w-full sm:max-w-lg max-h-[92dvh] flex flex-col bg-[#FAF8F3] rounded-t-[1.75rem] sm:rounded-[1.75rem] border border-[#DDD7C9] shadow-2xl overflow-hidden">
        {/* Sticky Header + 2-Tab Switcher */}
        <div className="px-5 pt-4 pb-3 border-b border-[#EFECE4] space-y-3 shrink-0 bg-[#FAF8F3]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-base font-bold text-[#2D251E]">
              <Film className="w-4 h-4 text-[#C48E63]" />
              <span>Reels / YouTube 影片抽景點</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-[#EFECE4] flex items-center justify-center text-[#5C5044]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#EFECE4] text-xs font-bold">
            <button
              type="button"
              onClick={() => setTab('import')}
              className={`py-2 rounded-xl transition-colors flex items-center justify-center gap-1 ${
                tab === 'import' ? 'bg-[#2D251E] text-[#FAF8F3]' : 'text-[#5C5044]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" /> 貼網址抽景點
            </button>
            <button
              type="button"
              onClick={() => setTab('setup')}
              className={`py-2 rounded-xl transition-colors flex items-center justify-center gap-1 ${
                tab === 'setup' ? 'bg-[#2D251E] text-[#FAF8F3]' : 'text-[#5C5044]'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>3 步驟免費設定</span>
              {!isIgReady && (
                <span className="w-2 h-2 rounded-full bg-[#C83D33]" />
              )}
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 space-y-4">
          {tab === 'import' && (
            <>
              {/* Connection Status Pill */}
              <div
                className={`px-3.5 py-2.5 rounded-2xl border text-xs flex items-center justify-between gap-2 ${
                  isIgReady
                    ? 'bg-[#2DB400]/10 border-[#2DB400]/30 text-[#1B6E00]'
                    : 'bg-[#F2CA62]/25 border-[#E6BC52] text-[#59400A]'
                }`}
              >
                <span className="font-semibold">
                  {isIgReady
                    ? '✅ IG Reels ＆ YouTube 全自動辨識已就緒！'
                    : isYtReady
                      ? '▶️ YouTube 已就緒；若要貼 IG Reels 請補完步驟 2＆3'
                      : '💡 首次貼 IG Reels 網址需先完成「3 步驟免費設定」（約 3 分鐘）'}
                </span>
                {!isIgReady && (
                  <button
                    type="button"
                    onClick={() => setTab('setup')}
                    className="px-2.5 py-1 rounded-full bg-[#2D251E] text-[#FAF8F3] font-bold shrink-0"
                  >
                    去設定 →
                  </button>
                )}
              </div>

              {/* Input Form */}
              <form onSubmit={handleAnalyze} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#5C5044]">
                    貼上 IG Reels 分享網址、YouTube 網址（或貼文文字）
                  </label>
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EFECE4] text-xs font-semibold text-[#5C5044]"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-[#C48E63]" /> 貼上
                  </button>
                </div>

                <textarea
                  rows={3}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="例：https://www.instagram.com/reel/xxxxxx/&#10;或 https://youtube.com/shorts/xxxxxx"
                  className="input-cream text-[14px] min-w-0"
                />

                <button
                  type="submit"
                  disabled={analyzing || saving || !inputText.trim()}
                  className="w-full py-3 rounded-2xl bg-[#F2CA62] text-[#3F2E0C] text-sm font-bold flex items-center justify-center gap-2 doodle-btn disabled:opacity-50"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>AI 正在看影片整理景點中…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>開始辨識影片景點（先列清單給我挑）</span>
                    </>
                  )}
                </button>
              </form>

              {statusMsg && (
                <div className="doodle-card-soft p-3 text-xs font-semibold text-[#5C5044] flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#C48E63] shrink-0" />
                  <span>{statusMsg}</span>
                </div>
              )}

              {errorMsg && (
                <div className="p-3.5 rounded-2xl bg-[#C83D33]/10 border border-[#C83D33]/30 text-xs font-semibold text-[#9B2921] leading-relaxed">
                  ⚠️ {errorMsg}
                </div>
              )}

              {/* Candidate Selection Checklist */}
              {candidates.length > 0 && (
                <div className="space-y-3 pt-1">
                  <div className="doodle-card-soft p-3 space-y-2">
                    <div className="text-xs font-bold text-[#2D251E]">✨ {summary}</div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setCandidates((prev) => prev.map((c) => ({ ...c, selected: true })))
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#FAF8F3] border border-[#DDD7C9] font-semibold"
                        >
                          全選
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCandidates((prev) => prev.map((c) => ({ ...c, selected: false })))
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#FAF8F3] border border-[#DDD7C9] font-semibold"
                        >
                          全不選
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#7A6E61] font-medium">批次放入：</span>
                        <select
                          value={bulkDayId}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBulkDayId(val);
                            setCandidates((prev) =>
                              prev.map((c) => ({ ...c, targetDayId: val }))
                            );
                          }}
                          className="rounded-xl border border-[#DDD7C9] bg-[#FAF8F3] px-2.5 py-1 text-xs font-bold"
                        >
                          <option value={WISHLIST_TARGET_ID}>📌 先放「想去清單」</option>
                          {trip.days.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {candidates.map((cand) => {
                      const cat = CATEGORY_STYLE[cand.category];
                      return (
                        <div
                          key={cand.id}
                          className={`rounded-2xl border p-3.5 transition-all space-y-2 ${
                            cand.selected
                              ? 'bg-[#FAF8F3] border-[#C48E63] shadow-sm'
                              : 'bg-[#F1EEE7]/70 border-[#E5DFD2] opacity-60'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setCandidates((prev) =>
                                  prev.map((x) =>
                                    x.id === cand.id ? { ...x, selected: !x.selected } : x
                                  )
                                )
                              }
                              className={`w-5 h-5 mt-0.5 rounded-md flex items-center justify-center shrink-0 border transition-colors ${
                                cand.selected
                                  ? 'bg-[#F2CA62] border-[#E6BC52] text-[#3F2E0C]'
                                  : 'bg-[#FAF8F3] border-[#DDD7C9]'
                              }`}
                            >
                              {cand.selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </button>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${cat.badgeClass}`}
                                >
                                  {cat.emoji} {cand.category}
                                </span>
                                <span className="text-[14.5px] font-bold text-[#2D251E]">
                                  {cand.title}
                                </span>
                              </div>
                              {cand.localName && (
                                <div className="text-xs font-medium text-[#7A6E61] mt-0.5">
                                  {cand.localName}
                                </div>
                              )}
                              {cand.note && (
                                <p className="text-xs text-[#5C5044] leading-relaxed mt-1">
                                  {cand.note}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-[#EFECE4]">
                                <span className="text-[11.5px] text-[#7A6E61]">
                                  {cand.transport ? `📍 ${cand.transport}` : `⏱️ ${cand.durationMins}分`}
                                  {cand.cost ? ` · ${sym}${cand.cost.toLocaleString()}` : ''}
                                </span>
                                <select
                                  value={cand.targetDayId}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setCandidates((prev) =>
                                      prev.map((x) =>
                                        x.id === cand.id ? { ...x, targetDayId: val } : x
                                      )
                                    );
                                  }}
                                  className="rounded-lg border border-[#DDD7C9] bg-[#F1EEE7] px-2 py-1 text-[11.5px] font-semibold text-[#2D251E]"
                                >
                                  <option value={WISHLIST_TARGET_ID}>📌 想去清單</option>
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
                </div>
              )}
            </>
          )}

          {tab === 'setup' && (
            <form onSubmit={handleSaveSettings} className="space-y-4">
              {/* IG Safety Reassurance */}
              <div className="p-3.5 rounded-2xl bg-[#2DB400]/10 border border-[#2DB400]/30 text-xs text-[#1B6E00] flex items-start gap-2 leading-relaxed">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <strong>100% 不會影響或鎖定妳的 IG 帳號！</strong>
                  全程不登入 IG、不需 IG 密碼與 Cookie；這三個免費金鑰只存在妳的手機與加密雲端保險箱，絕不公開。
                </div>
              </div>

              {/* Step 1: Gemini API Key */}
              <div className="doodle-card-soft p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#2D251E]">
                    ① 免費 Gemini API Key（看影片＋聽旁白）
                  </span>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-[#9A7148] underline shrink-0"
                  >
                    免費領取 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-[11.5px] text-[#6B5E51]">
                  用個人 Gmail 登入點「Create API Key」複製（若有幫 BoboCalo 辦過直接貼同一把即可）。
                </p>
                <div className="relative">
                  <input
                    type={showGemini ? 'text' : 'password'}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={config.geminiApiKey}
                    onChange={(e) => setConfig({ ...config, geminiApiKey: e.target.value })}
                    placeholder="AIzaSy..."
                    className="input-cream py-2 pr-9 text-xs min-w-0 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGemini((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A7E70]"
                  >
                    {showGemini ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Step 2: Apify Token */}
              <div className="doodle-card-soft p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#2D251E]">
                    ② 免費 Apify API Token（每月送 $5 ≈ 1,800 支 Reels）
                  </span>
                  <a
                    href="https://console.apify.com/settings/integrations"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-[#9A7148] underline shrink-0"
                  >
                    免費領取 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-[11.5px] text-[#6B5E51]">
                  用個人 Gmail／GitHub 免費註冊（免綁信用卡），到 Integrations 複製「Personal API token」。
                </p>
                <div className="relative">
                  <input
                    type={showApify ? 'text' : 'password'}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={config.apifyToken}
                    onChange={(e) => setConfig({ ...config, apifyToken: e.target.value })}
                    placeholder="apify_api_..."
                    className="input-cream py-2 pr-9 text-xs min-w-0 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApify((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A7E70]"
                  >
                    {showApify ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Step 3: Cloudflare Worker */}
              <div className="doodle-card-soft p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#2D251E]">
                    ③ 免費 Cloudflare Worker 中繼網址（30 秒貼上即完成）
                  </span>
                  <a
                    href="https://dash.cloudflare.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-[#9A7148] underline shrink-0"
                  >
                    開啟後台 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <ol className="text-[11.5px] text-[#6B5E51] space-y-1 list-decimal pl-4 leading-relaxed">
                  <li>
                    登入 Cloudflare → 左側選 <strong>Workers &amp; Pages</strong> → 點{' '}
                    <strong>Create</strong> → 選 <strong>Hello World</strong> → 按 Deploy。
                  </li>
                  <li>
                    點 <strong>Edit code</strong> → 全選刪掉原本範例 → 點下方按鈕複製我的程式碼貼上 → 按右上角{' '}
                    <strong>Deploy</strong>。
                  </li>
                  <li>把產出的 <code>https://xxx.workers.dev</code> 網址貼進下方即可！</li>
                </ol>

                <button
                  type="button"
                  onClick={handleCopyWorkerCode}
                  className="w-full py-2.5 rounded-xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-bold flex items-center justify-center gap-1.5 doodle-btn"
                >
                  <Copy className="w-3.5 h-3.5" /> 📋 一鍵複製 Worker 完整程式碼
                </button>

                <div className="flex gap-1.5">
                  <input
                    type="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={config.workerUrl}
                    onChange={(e) => setConfig({ ...config, workerUrl: e.target.value })}
                    placeholder="https://bobo-reel.你的帳號.workers.dev"
                    className="input-cream py-2 text-xs flex-1 min-w-0 font-mono"
                  />
                  <button
                    type="button"
                    disabled={testingWorker}
                    onClick={handleTestWorker}
                    className="px-3 rounded-xl bg-[#EFECE4] border border-[#DDD7C9] text-xs font-bold text-[#2D251E] inline-flex items-center gap-1 shrink-0"
                  >
                    <Plug className="w-3.5 h-3.5 text-[#C48E63]" />
                    {testingWorker ? '測試中' : '測試'}
                  </button>
                </div>
                {workerTestMsg && (
                  <div className="text-xs font-semibold text-[#5C5044]">{workerTestMsg}</div>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-sm font-bold doodle-btn"
              >
                💾 儲存這 3 項設定
              </button>
            </form>
          )}
        </div>

        {/* Sticky Footer when candidates are ready */}
        {tab === 'import' && candidates.length > 0 && (
          <div className="px-5 py-3.5 border-t border-[#EFECE4] bg-[#FAF8F3] flex items-center justify-between gap-2 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            <span className="text-xs font-bold text-[#5C5044]">
              已選擇 <span className="text-[#C48E63] text-sm">{selectedCount}</span> /{' '}
              {candidates.length} 個地點
            </span>
            <button
              type="button"
              disabled={selectedCount === 0 || saving}
              onClick={handleConfirmAdd}
              className="px-5 py-2.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-bold doodle-btn disabled:opacity-40 inline-flex items-center gap-1.5"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> 定位存入中…
                </>
              ) : (
                <>✨ 加入已勾選的 {selectedCount} 個景點</>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
