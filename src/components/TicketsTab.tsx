import React, { useState } from 'react';
import { Plane, Building2, Ticket, Plus, Trash2, Maximize2, X, Upload, Edit3, ExternalLink } from 'lucide-react';
import { CURRENCY_META, FlightInfo, HotelInfo, TripPlan, VoucherItem } from '../types/trip';
import { compressImageToDataUrl } from '../utils/tripUtils';

interface TicketsTabProps {
  trip: TripPlan;
  readOnly: boolean;
  onUpdateTrip: (updater: (t: TripPlan) => TripPlan) => void;
  onToast: (msg: string) => void;
}

export const TicketsTab: React.FC<TicketsTabProps> = ({
  trip,
  readOnly,
  onUpdateTrip,
  onToast,
}) => {
  const [taxiHotel, setTaxiHotel] = useState<HotelInfo | null>(null);
  const [zoomPhoto, setZoomPhoto] = useState<{ title: string; url: string } | null>(null);
  const [editingFlight, setEditingFlight] = useState<FlightInfo | null>(null);
  const [editingHotel, setEditingHotel] = useState<HotelInfo | null>(null);
  const [addingVoucher, setAddingVoucher] = useState(false);

  const [vTitle, setVTitle] = useState('');
  const [vSub, setVSub] = useState('');
  const [vCode, setVCode] = useState('');
  const [vNote, setVNote] = useState('');
  const [vPhoto, setVPhoto] = useState<string | undefined>(undefined);

  const sym = CURRENCY_META[trip.currency].symbol;

  const handleVoucherFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 1100, 0.78);
      setVPhoto(dataUrl);
      onToast('📸 圖片已壓縮完成，儲存後會存入離線保險箱！');
    } catch {
      onToast('⚠️ 圖片讀取失敗');
    }
  };

  const handleUploadExistingVoucherPhoto = async (
    voucherId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 1100, 0.78);
      onUpdateTrip((t) => ({
        ...t,
        vouchers: t.vouchers.map((v) => (v.id === voucherId ? { ...v, photoUrl: dataUrl } : v)),
      }));
      onToast('📸 已附上離線憑證截圖！');
    } catch {
      onToast('⚠️ 圖片讀取失敗');
    }
  };

  const saveNewVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vTitle.trim()) return;
    const item: VoucherItem = {
      id: `vc-${Date.now().toString(36)}`,
      title: vTitle.trim(),
      subtitle: vSub.trim() || undefined,
      category: '門票',
      code: vCode.trim() || undefined,
      note: vNote.trim() || undefined,
      photoUrl: vPhoto,
    };
    onUpdateTrip((t) => ({ ...t, vouchers: [item, ...t.vouchers] }));
    setVTitle('');
    setVSub('');
    setVCode('');
    setVNote('');
    setVPhoto(undefined);
    setAddingVoucher(false);
    onToast('✅ 已新增憑證卡片！');
  };

  return (
    <div className="space-y-4">
      {/* Flights */}
      <div className="doodle-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-extrabold">
            <Plane className="w-4 h-4 text-[#C48E63]" />
            <span>去回程航班資訊</span>
          </div>
          {!readOnly && (
            <button
              onClick={() =>
                setEditingFlight({
                  id: `fl-${Date.now().toString(36)}`,
                  direction: '去程',
                  airline: '',
                  flightNo: '',
                  date: trip.startDate,
                  fromCode: 'TPE',
                  fromName: '桃園機場',
                  departTime: '08:00',
                  toCode: 'PUS',
                  toName: '金海機場',
                  arriveTime: '11:30',
                  pnr: '',
                  baggage: '託運 20kg · 手提 7kg',
                  note: '',
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EFECE4] border border-[#DDD7C9] text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" /> 新增航班
            </button>
          )}
        </div>

        <div className="space-y-2.5">
          {trip.flights.map((fl) => (
            <div
              key={fl.id}
              className={`rounded-2xl p-3.5 border space-y-2 ${
                fl.direction === '去程'
                  ? 'bg-[#F2CA62]/25 border-[#E6BC52]'
                  : 'bg-[#EFECE4] border-[#DDD7C9]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#2D251E]">
                  {fl.direction} · {fl.date} · {fl.airline}
                </span>
                <div className="flex items-center gap-1.5">
                  {fl.flightNo && !fl.flightNo.includes('→') && (
                    <a
                      href={`https://www.google.com/search?q=${encodeURIComponent(`${fl.flightNo} flight status`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-xs font-bold text-[#1E3158] underline"
                    >
                      即時動態 <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {!readOnly && (
                    <button
                      onClick={() => setEditingFlight(fl)}
                      className="p-1 rounded-lg bg-[#FAF8F3] border border-[#DDD7C9] text-[#5C5044]"
                      title="編輯航班"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-lg font-black leading-none">{fl.fromCode}</div>
                  <div className="text-xs font-bold text-[#5C5044] mt-0.5">
                    {fl.fromName} {fl.departTime}
                  </div>
                </div>
                <div className="text-center px-2">
                  <div className="text-xs font-extrabold text-[#8A7E70]">{fl.flightNo}</div>
                  <div className="text-xs text-[#C48E63]">─── ✈️ ───</div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-black leading-none">{fl.toCode}</div>
                  <div className="text-xs font-bold text-[#5C5044] mt-0.5">
                    {fl.toName} {fl.arriveTime}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {fl.pnr && (
                  <span className="px-2 py-0.5 rounded-full bg-[#FAF8F3] border border-[#DDD7C9] font-bold">
                    PNR: {fl.pnr}
                  </span>
                )}
                {fl.baggage && (
                  <span className="px-2 py-0.5 rounded-full bg-[#FAF8F3] border border-[#DDD7C9] font-bold">
                    🧳 {fl.baggage}
                  </span>
                )}
              </div>
              {fl.note && <div className="text-xs text-[#5C5044] leading-relaxed">📝 {fl.note}</div>}
            </div>
          ))}
        </div>
      </div>

      {/* Hotels + Full-Screen Taxi Driver Card */}
      <div className="doodle-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-extrabold">
            <Building2 className="w-4 h-4 text-[#C48E63]" />
            <span>住宿飯店 ＆ 計程車大字卡</span>
          </div>
          {!readOnly && (
            <button
              onClick={() =>
                setEditingHotel({
                  id: `ht-${Date.now().toString(36)}`,
                  name: '',
                  localName: '',
                  localAddress: '',
                  checkIn: `${trip.startDate} 15:00`,
                  checkOut: `${trip.endDate} 11:00`,
                  nights: 2,
                  bookingRef: '',
                  phone: '',
                  cost: 0,
                  note: '',
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EFECE4] border border-[#DDD7C9] text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" /> 新增住宿
            </button>
          )}
        </div>

        <div className="space-y-3">
          {trip.hotels.map((ht) => (
            <div key={ht.id} className="doodle-card-soft p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-extrabold text-[#2D251E]">{ht.name}</div>
                  <div className="text-xs font-bold text-[#5C5044] mt-0.5">{ht.localName}</div>
                </div>
                {!readOnly && (
                  <button
                    onClick={() => setEditingHotel(ht)}
                    className="p-1.5 rounded-lg bg-[#FAF8F3] border border-[#DDD7C9] text-[#5C5044]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="text-xs text-[#5C5044]">📍 {ht.localAddress}</div>
              <div className="flex flex-wrap gap-1.5 text-xs font-bold text-[#5C5044]">
                <span className="px-2 py-0.5 rounded-full bg-[#FAF8F3] border border-[#DDD7C9]">
                  Check-in {ht.checkIn}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#FAF8F3] border border-[#DDD7C9]">
                  Out {ht.checkOut}（{ht.nights} 晚）
                </span>
                {ht.cost ? (
                  <span className="px-2 py-0.5 rounded-full bg-[#FAF8F3] border border-[#DDD7C9] text-[#C48E63]">
                    {sym}
                    {ht.cost.toLocaleString()}
                  </span>
                ) : null}
              </div>
              {ht.bookingRef && (
                <div className="text-xs text-[#8A7E70]">訂房代號：{ht.bookingRef}</div>
              )}
              {ht.note && <div className="text-xs text-[#5C5044]">📝 {ht.note}</div>}
              <button
                onClick={() => setTaxiHotel(ht)}
                className="w-full py-2.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-extrabold flex items-center justify-center gap-1.5 doodle-btn"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                🚕 全螢幕放大給計程車司機看（離線可用）
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Vouchers & Offline Screenshot Wall */}
      <div className="doodle-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-extrabold">
            <Ticket className="w-4 h-4 text-[#C48E63]" />
            <span>票券憑證 ＆ 離線截圖牆</span>
          </div>
          {!readOnly && (
            <button
              onClick={() => setAddingVoucher((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F2CA62] text-[#3F2E0C] text-xs font-extrabold doodle-btn"
            >
              <Plus className="w-3.5 h-3.5" /> 新增憑證
            </button>
          )}
        </div>

        {addingVoucher && (
          <form onSubmit={saveNewVoucher} className="doodle-card-soft p-3 space-y-2">
            <input
              required
              value={vTitle}
              onChange={(e) => setVTitle(e.target.value)}
              placeholder="憑證名稱（例：Visit Busan Pass QR / 膠囊列車預約單）"
              className="input-cream py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={vSub}
                onChange={(e) => setVSub(e.target.value)}
                placeholder="副標題／場次時間"
                className="input-cream py-2 text-xs"
              />
              <input
                value={vCode}
                onChange={(e) => setVCode(e.target.value)}
                placeholder="預約代號／編號"
                className="input-cream py-2 text-xs"
              />
            </div>
            <input
              value={vNote}
              onChange={(e) => setVNote(e.target.value)}
              placeholder="備註說明"
              className="input-cream py-2 text-xs"
            />
            <label className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-dashed border-[#C48E63] bg-[#FAF8F3] text-xs font-bold text-[#5C5044] cursor-pointer">
              <Upload className="w-4 h-4 text-[#C48E63]" />
              <span>{vPhoto ? '✅ 已附上憑證截圖（點我更換）' : '上傳 QR Code／訂單截圖（自動離線保存）'}</span>
              <input type="file" accept="image/*" onChange={handleVoucherFile} className="hidden" />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingVoucher(false)}
                className="px-3 py-1.5 rounded-xl bg-[#FAF8F3] text-xs font-bold text-[#5C5044]"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-[#2D251E] text-[#FAF8F3] text-xs font-extrabold"
              >
                儲存憑證
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2.5">
          {trip.vouchers.map((vc) => (
            <div key={vc.id} className="doodle-card-soft p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-[#2D251E]">{vc.title}</div>
                  {vc.subtitle && <div className="text-xs text-[#5C5044] mt-0.5">{vc.subtitle}</div>}
                  {vc.code && (
                    <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-[#FAF8F3] border border-[#DDD7C9] text-xs font-bold text-[#2D251E]">
                      🎫 {vc.code}
                    </span>
                  )}
                </div>
                {!readOnly && (
                  <button
                    onClick={() =>
                      onUpdateTrip((t) => ({
                        ...t,
                        vouchers: t.vouchers.filter((x) => x.id !== vc.id),
                      }))
                    }
                    className="p-1.5 rounded-lg text-[#8A7E70] hover:text-[#C83D33]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {vc.note && <div className="text-xs text-[#5C5044] leading-relaxed">📝 {vc.note}</div>}
              {vc.photoUrl ? (
                <button
                  onClick={() => setZoomPhoto({ title: vc.title, url: vc.photoUrl! })}
                  className="block w-full rounded-xl overflow-hidden border border-[#DDD7C9] bg-[#FAF8F3]"
                >
                  <img
                    src={vc.photoUrl}
                    alt={vc.title}
                    className="w-full max-h-44 object-contain bg-[#FAF8F3]"
                  />
                  <div className="py-1 text-xs font-bold text-[#5C5044] bg-[#EFECE4]">
                    🔍 點擊全螢幕放大掃碼（已存離線保險箱）
                  </div>
                </button>
              ) : (
                !readOnly && (
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF8F3] border border-[#DDD7C9] text-xs font-bold text-[#5C5044] cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#C48E63]" />
                    補上傳 QR / 訂單截圖
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleUploadExistingVoucherPhoto(vc.id, e)}
                      className="hidden"
                    />
                  </label>
                )
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Full-Screen Taxi Driver Card Modal */}
      {taxiHotel && (
        <div className="fixed inset-0 z-50 bg-[#FAF8F3] p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="px-3.5 py-1.5 rounded-full bg-[#F2CA62] text-[#3F2E0C] text-xs font-extrabold">
              🚕 計程車司機大字卡
            </span>
            <button
              onClick={() => setTaxiHotel(null)}
              className="px-3.5 py-1.5 rounded-full bg-[#EFECE4] border border-[#DDD7C9] text-xs font-extrabold"
            >
              ✕ 關閉
            </button>
          </div>
          <div className="my-auto space-y-5 max-w-xl mx-auto w-full">
            <div className="text-sm font-bold text-[#8A7E70]">
              기사님, 여기로 가주세요（請載我到這個地址）
            </div>
            <div className="p-5 rounded-3xl bg-[#EFECE4] border-2 border-[#2D251E] space-y-3">
              <div className="text-2xl sm:text-3xl font-black text-[#2D251E] leading-snug">
                {taxiHotel.localName || taxiHotel.name}
              </div>
              <div className="text-2xl sm:text-4xl font-black text-[#2D251E] leading-snug break-words">
                {taxiHotel.localAddress}
              </div>
            </div>
            <div className="text-sm font-bold text-[#5C5044]">{taxiHotel.name}</div>
            {taxiHotel.phone && (
              <div className="text-base font-extrabold text-[#2D251E]">📞 {taxiHotel.phone}</div>
            )}
          </div>
          <div className="text-center text-xs text-[#8A7E70]">
            100% 離線可用 · 建議將手機螢幕調亮後橫放給司機查看
          </div>
        </div>
      )}

      {/* Full-Screen Voucher Photo Zoom */}
      {zoomPhoto && (
        <div
          onClick={() => setZoomPhoto(null)}
          className="fixed inset-0 z-50 bg-[#171210]/90 p-4 flex flex-col items-center justify-center gap-3"
        >
          <div className="w-full max-w-lg flex items-center justify-between text-[#FAF8F3]">
            <span className="text-sm font-extrabold truncate">{zoomPhoto.title}</span>
            <button
              onClick={() => setZoomPhoto(null)}
              className="w-8 h-8 rounded-full bg-[#FAF8F3]/15 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <img
            src={zoomPhoto.url}
            alt={zoomPhoto.title}
            className="max-w-full max-h-[80vh] rounded-2xl bg-white object-contain"
          />
        </div>
      )}

      {/* Edit Flight Modal */}
      {editingFlight && (
        <div className="fixed inset-0 z-50 bg-[#2D251E]/45 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onUpdateTrip((t) => {
                const exists = t.flights.some((f) => f.id === editingFlight.id);
                return {
                  ...t,
                  flights: exists
                    ? t.flights.map((f) => (f.id === editingFlight.id ? editingFlight : f))
                    : [...t.flights, editingFlight],
                };
              });
              setEditingFlight(null);
              onToast('✈️ 航班資訊已更新！');
            }}
            className="sheet-enter w-full sm:max-w-md max-h-[90vh] overflow-y-auto bg-[#FAF8F3] rounded-t-[1.75rem] sm:rounded-[1.75rem] border border-[#DDD7C9] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-extrabold">✈️ 編輯航班</div>
              <button
                type="button"
                onClick={() => setEditingFlight(null)}
                className="w-7 h-7 rounded-full bg-[#EFECE4] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={editingFlight.direction}
                onChange={(e) =>
                  setEditingFlight({
                    ...editingFlight,
                    direction: e.target.value as FlightInfo['direction'],
                  })
                }
                className="input-cream py-2 text-xs"
              >
                <option value="去程">去程</option>
                <option value="回程">回程</option>
                <option value="其他">其他</option>
              </select>
              <input
                type="date"
                value={editingFlight.date}
                onChange={(e) => setEditingFlight({ ...editingFlight, date: e.target.value })}
                className="input-cream py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="航空公司（例：釜山航空）"
                value={editingFlight.airline}
                onChange={(e) => setEditingFlight({ ...editingFlight, airline: e.target.value })}
                className="input-cream py-2 text-xs"
              />
              <input
                placeholder="航班號（例：BX798）"
                value={editingFlight.flightNo}
                onChange={(e) => setEditingFlight({ ...editingFlight, flightNo: e.target.value })}
                className="input-cream py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                placeholder="出發代碼 TPE"
                value={editingFlight.fromCode}
                onChange={(e) => setEditingFlight({ ...editingFlight, fromCode: e.target.value })}
                className="input-cream py-2 text-xs"
              />
              <input
                placeholder="出發地"
                value={editingFlight.fromName}
                onChange={(e) => setEditingFlight({ ...editingFlight, fromName: e.target.value })}
                className="input-cream py-2 text-xs"
              />
              <input
                type="time"
                value={editingFlight.departTime}
                onChange={(e) => setEditingFlight({ ...editingFlight, departTime: e.target.value })}
                className="input-cream py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                placeholder="抵達代碼 PUS"
                value={editingFlight.toCode}
                onChange={(e) => setEditingFlight({ ...editingFlight, toCode: e.target.value })}
                className="input-cream py-2 text-xs"
              />
              <input
                placeholder="抵達地"
                value={editingFlight.toName}
                onChange={(e) => setEditingFlight({ ...editingFlight, toName: e.target.value })}
                className="input-cream py-2 text-xs"
              />
              <input
                type="time"
                value={editingFlight.arriveTime}
                onChange={(e) => setEditingFlight({ ...editingFlight, arriveTime: e.target.value })}
                className="input-cream py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="訂位代號 PNR"
                value={editingFlight.pnr || ''}
                onChange={(e) => setEditingFlight({ ...editingFlight, pnr: e.target.value })}
                className="input-cream py-2 text-xs"
              />
              <input
                placeholder="行李額度"
                value={editingFlight.baggage || ''}
                onChange={(e) => setEditingFlight({ ...editingFlight, baggage: e.target.value })}
                className="input-cream py-2 text-xs"
              />
            </div>
            <textarea
              rows={2}
              placeholder="備註"
              value={editingFlight.note || ''}
              onChange={(e) => setEditingFlight({ ...editingFlight, note: e.target.value })}
              className="input-cream py-2 text-xs"
            />
            <div className="flex justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  onUpdateTrip((t) => ({
                    ...t,
                    flights: t.flights.filter((f) => f.id !== editingFlight.id),
                  }));
                  setEditingFlight(null);
                }}
                className="px-3 py-2 rounded-xl bg-[#C83D33]/12 text-[#C83D33] text-xs font-bold"
              >
                刪除
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#2D251E] text-[#FAF8F3] text-xs font-extrabold"
              >
                儲存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Hotel Modal */}
      {editingHotel && (
        <div className="fixed inset-0 z-50 bg-[#2D251E]/45 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onUpdateTrip((t) => {
                const exists = t.hotels.some((h) => h.id === editingHotel.id);
                return {
                  ...t,
                  hotels: exists
                    ? t.hotels.map((h) => (h.id === editingHotel.id ? editingHotel : h))
                    : [...t.hotels, editingHotel],
                };
              });
              setEditingHotel(null);
              onToast('🏨 住宿資訊已更新！');
            }}
            className="sheet-enter w-full sm:max-w-md max-h-[90vh] overflow-y-auto bg-[#FAF8F3] rounded-t-[1.75rem] sm:rounded-[1.75rem] border border-[#DDD7C9] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-extrabold">🏨 編輯住宿飯店</div>
              <button
                type="button"
                onClick={() => setEditingHotel(null)}
                className="w-7 h-7 rounded-full bg-[#EFECE4] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              required
              placeholder="飯店中文／英文名"
              value={editingHotel.name}
              onChange={(e) => setEditingHotel({ ...editingHotel, name: e.target.value })}
              className="input-cream py-2 text-xs"
            />
            <input
              placeholder="當地語言飯店名（司機大字卡用，例：롯데호텔 부산）"
              value={editingHotel.localName}
              onChange={(e) => setEditingHotel({ ...editingHotel, localName: e.target.value })}
              className="input-cream py-2 text-xs"
            />
            <input
              placeholder="當地語言完整地址（司機大字卡用）"
              value={editingHotel.localAddress}
              onChange={(e) => setEditingHotel({ ...editingHotel, localAddress: e.target.value })}
              className="input-cream py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Check-in 時間"
                value={editingHotel.checkIn}
                onChange={(e) => setEditingHotel({ ...editingHotel, checkIn: e.target.value })}
                className="input-cream py-2 text-xs"
              />
              <input
                placeholder="Check-out 時間"
                value={editingHotel.checkOut}
                onChange={(e) => setEditingHotel({ ...editingHotel, checkOut: e.target.value })}
                className="input-cream py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={1}
                placeholder="晚數"
                value={editingHotel.nights}
                onChange={(e) =>
                  setEditingHotel({ ...editingHotel, nights: parseInt(e.target.value, 10) || 1 })
                }
                className="input-cream py-2 text-xs"
              />
              <input
                type="number"
                min={0}
                placeholder={`總房價(${sym})`}
                value={editingHotel.cost || ''}
                onChange={(e) =>
                  setEditingHotel({ ...editingHotel, cost: parseFloat(e.target.value) || 0 })
                }
                className="input-cream py-2 text-xs col-span-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="訂房代號"
                value={editingHotel.bookingRef || ''}
                onChange={(e) => setEditingHotel({ ...editingHotel, bookingRef: e.target.value })}
                className="input-cream py-2 text-xs"
              />
              <input
                placeholder="聯絡電話"
                value={editingHotel.phone || ''}
                onChange={(e) => setEditingHotel({ ...editingHotel, phone: e.target.value })}
                className="input-cream py-2 text-xs"
              />
            </div>
            <textarea
              rows={2}
              placeholder="寄放行李／入住備註"
              value={editingHotel.note || ''}
              onChange={(e) => setEditingHotel({ ...editingHotel, note: e.target.value })}
              className="input-cream py-2 text-xs"
            />
            <div className="flex justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  onUpdateTrip((t) => ({
                    ...t,
                    hotels: t.hotels.filter((h) => h.id !== editingHotel.id),
                  }));
                  setEditingHotel(null);
                }}
                className="px-3 py-2 rounded-xl bg-[#C83D33]/12 text-[#C83D33] text-xs font-bold"
              >
                刪除
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#2D251E] text-[#FAF8F3] text-xs font-extrabold"
              >
                儲存
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
