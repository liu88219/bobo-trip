import React, { useState } from 'react';
import { X, MapPin, Search, Trash2 } from 'lucide-react';
import { SpotCategory, SpotItem, SpotTag, TripDay } from '../types/trip';
import { geocodePlaceNominatim, parseCoordsFromUrl } from '../utils/tripUtils';

const CATEGORIES: SpotCategory[] = ['景點', '美食', '咖啡廳', '購物', '汗蒸幕', '住宿', '交通'];
const ALL_TAGS: SpotTag[] = ['必去', '雨備', 'VBP免費', '需預約', 'SES'];

interface SpotModalProps {
  initial?: SpotItem | null;
  days: TripDay[];
  currentDayId: string;
  currencySymbol: string;
  onClose: () => void;
  onSave: (spot: SpotItem, targetDayId: string) => void;
  onDelete?: (spotId: string) => void;
}

export const SpotModal: React.FC<SpotModalProps> = ({
  initial,
  days,
  currentDayId,
  currencySymbol,
  onClose,
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState(initial?.title || '');
  const [localName, setLocalName] = useState(initial?.localName || '');
  const [category, setCategory] = useState<SpotCategory>(initial?.category || '景點');
  const [targetDayId, setTargetDayId] = useState(currentDayId);
  const [fixedTime, setFixedTime] = useState(initial?.fixedTime || '');
  const [durationMins, setDurationMins] = useState(String(initial?.durationMins ?? 90));
  const [travelMinsAfter, setTravelMinsAfter] = useState(String(initial?.travelMinsAfter ?? 15));
  const [transport, setTransport] = useState(initial?.transport || '');
  const [address, setAddress] = useState(initial?.address || '');
  const [mapInput, setMapInput] = useState('');
  const [lat, setLat] = useState(initial?.lat !== undefined ? String(initial.lat) : '');
  const [lng, setLng] = useState(initial?.lng !== undefined ? String(initial.lng) : '');
  const [cost, setCost] = useState(initial?.cost !== undefined ? String(initial.cost) : '');
  const [tags, setTags] = useState<SpotTag[]>(initial?.tags || ['必去']);
  const [note, setNote] = useState(initial?.note || '');
  const [link, setLink] = useState(initial?.link || '');
  const [geoMsg, setGeoMsg] = useState('');
  const [geoLoading, setGeoLoading] = useState(false);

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
      setGeoMsg('⚠️ 找不到 @緯度,經度，可改點「免費搜尋定位」');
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
      setGeoMsg('查無結果，可改貼 Google Maps 網址或英文／韓文店名再試');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const latNum = lat.trim() ? parseFloat(lat) : undefined;
    const lngNum = lng.trim() ? parseFloat(lng) : undefined;
    const spot: SpotItem = {
      id: initial?.id || `spot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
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
    <div className="fixed inset-0 z-50 bg-[#2D251E]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="sheet-enter w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-[#FAF8F3] rounded-t-[1.75rem] sm:rounded-[1.75rem] border border-[#DDD7C9] p-5 space-y-3.5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[#2D251E]">
            {initial ? '✏️ 編輯行程點' : '✨ 新增行程點'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#EFECE4] flex items-center justify-center text-[#5C5044]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="label-cream">景點／餐廳名稱 *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例：海雲台 Hill Spa 汗蒸幕"
              className="input-cream"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="label-cream">當地名稱（韓文／日文，給 Naver / 司機用）</label>
              <input
                value={localName}
                onChange={(e) => setLocalName(e.target.value)}
                placeholder="例：힐스파"
                className="input-cream"
              />
            </div>
            <div>
              <label className="label-cream">安排在哪一天</label>
              <select
                value={targetDayId}
                onChange={(e) => setTargetDayId(e.target.value)}
                className="input-cream"
              >
                {days.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label-cream">分類</label>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setCategory(c)}
                  className={`px-3 py-1 rounded-full text-xs font-bold border ${
                    category === c
                      ? 'bg-[#2D251E] text-[#FAF8F3] border-[#2D251E]'
                      : 'bg-[#EFECE4] text-[#5C5044] border-[#DDD7C9]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="label-cream">固定時間（可留空）</label>
              <input
                type="time"
                value={fixedTime}
                onChange={(e) => setFixedTime(e.target.value)}
                className="input-cream px-2.5"
              />
            </div>
            <div>
              <label className="label-cream">停留（分鐘）</label>
              <input
                type="number"
                min={5}
                step={5}
                value={durationMins}
                onChange={(e) => setDurationMins(e.target.value)}
                className="input-cream"
              />
            </div>
            <div>
              <label className="label-cream">移動下站（分）</label>
              <input
                type="number"
                min={0}
                step={5}
                value={travelMinsAfter}
                onChange={(e) => setTravelMinsAfter(e.target.value)}
                className="input-cream"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="label-cream">交通方式／地鐵出口</label>
              <input
                value={transport}
                onChange={(e) => setTransport(e.target.value)}
                placeholder="例：2號線中洞站 7號出口"
                className="input-cream"
              />
            </div>
            <div>
              <label className="label-cream">預估每人花費（{currencySymbol}）</label>
              <input
                type="number"
                min={0}
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                placeholder="0"
                className="input-cream"
              />
            </div>
          </div>

          <div>
            <label className="label-cream">標籤</label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_TAGS.map((t) => (
                <button
                  type="button"
                  key={t}
                  onClick={() => toggleTag(t)}
                  className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                    tags.includes(t)
                      ? 'bg-[#F2CA62] text-[#3F2E0C] border-[#E6BC52]'
                      : 'bg-[#EFECE4] text-[#5C5044] border-[#DDD7C9]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Location & Coordinates helper */}
          <div className="doodle-card-soft p-3 space-y-2">
            <div className="text-xs font-extrabold text-[#2D251E] flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#C48E63]" /> 地圖定位（選填，填了就會出現在奶油地圖！）
            </div>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="地址（例：부산 해운대구 달맞이길117번길 11）"
              className="input-cream py-2 text-xs"
            />
            <div className="flex gap-1.5">
              <input
                value={mapInput}
                onChange={(e) => setMapInput(e.target.value)}
                placeholder="貼 Google Maps 網址自動抓座標…"
                className="input-cream py-2 text-xs flex-1"
              />
              <button
                type="button"
                onClick={handleParseMapUrl}
                className="px-3 rounded-xl bg-[#2D251E] text-[#FAF8F3] text-xs font-bold shrink-0"
              >
                抓座標
              </button>
              <button
                type="button"
                disabled={geoLoading}
                onClick={handleGeocode}
                className="px-3 rounded-xl bg-[#F2CA62] text-[#3F2E0C] text-xs font-bold shrink-0 inline-flex items-center gap-1"
              >
                <Search className="w-3.5 h-3.5" />
                定位
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                placeholder="緯度 lat (例 35.1585)"
                className="input-cream py-1.5 text-xs"
              />
              <input
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                placeholder="經度 lng (例 129.1753)"
                className="input-cream py-1.5 text-xs"
              />
            </div>
            {geoMsg && <div className="text-xs font-bold text-[#5C5044]">{geoMsg}</div>}
          </div>

          <div>
            <label className="label-cream">備註／必吃必拍／預約提醒</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="營業時間、預約代號、注意事項…"
              className="input-cream"
            />
          </div>

          <div>
            <label className="label-cream">參考連結（IG / 預約頁 / 官網，選填）</label>
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://..."
              className="input-cream"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2">
          {initial && onDelete ? (
            <button
              type="button"
              onClick={() => onDelete(initial.id)}
              className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-2xl bg-[#C83D33]/12 text-[#C83D33] text-xs font-extrabold"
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
              className="px-4 py-2.5 rounded-2xl bg-[#EFECE4] text-[#5C5044] text-xs font-extrabold"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-2xl bg-[#2D251E] text-[#FAF8F3] text-xs font-extrabold doodle-btn"
            >
              {initial ? '儲存變更' : '加入行程'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
