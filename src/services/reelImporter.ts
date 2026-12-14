import { CurrencyCode, SpotCategory, SpotItem, SpotTag } from '../types/trip';
import { geocodePlaceNominatim } from '../utils/tripUtils';

const LOCAL_REEL_CFG_KEY = 'bobotrip_reel_cfg_v1';

export interface ReelImporterConfig {
  workerUrl: string;
  apifyToken: string;
  geminiApiKey: string;
}

export interface ExtractedSpotCandidate {
  id: string;
  selected: boolean;
  targetDayId: string;
  title: string;
  localName?: string;
  category: SpotCategory;
  transport?: string;
  address?: string;
  durationMins: number;
  cost: number;
  tags: SpotTag[];
  note?: string;
  sourceUrl?: string;
}

export interface ReelExtractResponse {
  summary: string;
  mode: string;
  spots: ExtractedSpotCandidate[];
}

const VALID_CATS = new Set<SpotCategory>([
  '景點',
  '美食',
  '咖啡廳',
  '購物',
  '汗蒸幕',
  '住宿',
  '交通',
]);

const VALID_TAGS = new Set<SpotTag>(['必去', '雨備', 'VBP免費', '需預約', 'SES']);

export function loadReelConfig(): ReelImporterConfig {
  try {
    const raw = localStorage.getItem(LOCAL_REEL_CFG_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<ReelImporterConfig>;
      return {
        workerUrl: (p.workerUrl || '').trim(),
        apifyToken: (p.apifyToken || '').trim(),
        geminiApiKey: (p.geminiApiKey || '').trim(),
      };
    }
  } catch {
    // Ignore
  }
  return { workerUrl: '', apifyToken: '', geminiApiKey: '' };
}

export function saveReelConfig(cfg: ReelImporterConfig): void {
  const clean: ReelImporterConfig = {
    workerUrl: cfg.workerUrl.trim().replace(/\/+$/, ''),
    apifyToken: cfg.apifyToken.trim(),
    geminiApiKey: cfg.geminiApiKey.trim(),
  };
  try {
    localStorage.setItem(LOCAL_REEL_CFG_KEY, JSON.stringify(clean));
  } catch {
    // Ignore
  }
}

export function normalizeExtractedSpots(
  rawSpots: unknown,
  defaultDayId: string,
  sourceUrl?: string
): ExtractedSpotCandidate[] {
  if (!Array.isArray(rawSpots)) return [];
  return rawSpots
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((item, idx) => {
      const catRaw = String(item.category || '景點').trim() as SpotCategory;
      const category: SpotCategory = VALID_CATS.has(catRaw) ? catRaw : '景點';
      const tagsRaw = Array.isArray(item.tags) ? item.tags : [];
      const tags = tagsRaw
        .map((t) => String(t).trim() as SpotTag)
        .filter((t) => VALID_TAGS.has(t));
      return {
        id: `cand-${Date.now().toString(36)}-${idx}`,
        selected: true,
        targetDayId: defaultDayId,
        title: String(item.title || '').trim(),
        localName: String(item.localName || '').trim() || undefined,
        category,
        transport: String(item.transport || '').trim() || undefined,
        address: String(item.address || '').trim() || undefined,
        durationMins: Math.max(15, Number(item.durationMins) || 60),
        cost: Math.max(0, Number(item.cost) || 0),
        tags,
        note: String(item.note || '').trim() || undefined,
        sourceUrl,
      };
    })
    .filter((s) => s.title.length > 0);
}

export async function testWorkerHealth(workerUrl: string): Promise<{ ok: boolean; msg: string }> {
  const url = workerUrl.trim().replace(/\/+$/, '');
  if (!url) return { ok: false, msg: '請先填入 Cloudflare Worker 網址' };
  try {
    const res = await fetch(url, { method: 'GET' });
    if (!res.ok) return { ok: false, msg: `連線失敗 (HTTP ${res.status})` };
    const json = (await res.json()) as { ok?: boolean; service?: string };
    if (json?.ok) return { ok: true, msg: '✅ 中繼站連線正常！可以開始貼 IG Reels 網址了' };
    return { ok: false, msg: '回應格式不正確，請確認已貼上完整 Worker 程式碼' };
  } catch {
    return { ok: false, msg: '無法連線到該網址，請檢查是否拼錯或尚未 Deploy' };
  }
}

/**
 * Direct client-side Gemini extraction for YouTube URLs or pasted text
 * (Works even without Cloudflare Worker or Apify!)
 */
async function extractDirectViaGemini(params: {
  geminiKey: string;
  youtubeUrl?: string;
  pastedText?: string;
  destinationHint: string;
  currency: CurrencyCode;
  defaultDayId: string;
}): Promise<ReelExtractResponse> {
  const prompt = `你是專業旅遊行程規劃助手。請從以下內容抽出所有明確提到的旅遊景點、餐廳、咖啡廳、購物店或汗蒸幕。
目的地參考：${params.destinationHint || '依內容判斷'}，當地幣別：${params.currency}。
規則：
1. 嚴禁編造沒提到的地點。
2. 若為韓日景點請補上正確當地店名 localName；不確定留空。
3. category 限："景點"|"美食"|"咖啡廳"|"購物"|"汗蒸幕"|"住宿"|"交通"。
4. tags 限："必去"|"需預約"|"VBP免費"|"雨備"|"SES"（可空陣列）。
5. 只輸出純 JSON：{"summary":"一句話總結","spots":[{"title":"","localName":"","category":"美食","transport":"","address":"","durationMins":60,"cost":0,"tags":[],"note":""}]}
${params.pastedText ? `\n貼文內容：\n${params.pastedText}` : ''}`;

  const parts: Array<Record<string, unknown>> = [];
  if (params.youtubeUrl) {
    parts.push({ file_data: { file_uri: params.youtubeUrl } });
  }
  parts.push({ text: prompt });

  const models = ['gemini-2.5-flash', 'gemini-2.0-flash'];
  let lastErr = 'Gemini 解析失敗';
  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(params.geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
      }
    );
    if (!res.ok) {
      lastErr = `Gemini (${model}) HTTP ${res.status}`;
      continue;
    }
    const json = await res.json();
    const rawText = (json?.candidates?.[0]?.content?.parts || [])
      .map((p: { text?: string }) => p.text || '')
      .join('');
    if (!rawText) continue;
    const s = rawText.indexOf('{');
    const e = rawText.lastIndexOf('}');
    const parsed = JSON.parse(s >= 0 && e > s ? rawText.slice(s, e + 1) : rawText) as {
      summary?: string;
      spots?: unknown;
    };
    return {
      summary: parsed.summary || '已完成解析！請勾選想保留的地點',
      mode: params.youtubeUrl ? 'youtube-direct' : 'text-gemini',
      spots: normalizeExtractedSpots(parsed.spots, params.defaultDayId, params.youtubeUrl),
    };
  }
  throw new Error(lastErr);
}

/**
 * Simple zero-key local text splitter for numbered/bulleted lists when user pastes text without Gemini Key.
 */
export function extractSimpleTextKeyless(
  text: string,
  defaultDayId: string
): ReelExtractResponse {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2);
  const candidates: ExtractedSpotCandidate[] = [];
  const seen = new Set<string>();

  for (const line of lines) {
    if (/^https?:\/\//i.test(line) || /^#/.test(line)) continue;
    const cleaned = line
      .replace(/^[\d０-９]+[.)、．\s]+/, '')
      .replace(/^[•·\-*📍✨🍽️☕🛍️♨️📸]+\s*/, '')
      .trim();
    if (!cleaned || cleaned.length > 60) continue;
    const [titlePart, ...rest] = cleaned.split(/[：:｜|—–-]/);
    const title = (titlePart || '').trim();
    if (!title || title.length < 2 || seen.has(title)) continue;
    seen.add(title);
    const note = rest.join(' ').trim() || undefined;
    const cat: SpotCategory = /咖啡|cafe|coffee|甜點|可頌/i.test(cleaned)
      ? '咖啡廳'
      : /汗蒸|spa|溫泉/i.test(cleaned)
        ? '汗蒸幕'
        : /買|逛|mall|outlet|市場|olive|大創|選物/i.test(cleaned)
          ? '購物'
          : /吃|飯|麵|烤肉|湯|海鮮|醬蟹|餐廳|食堂|拉麵|壽司/i.test(cleaned)
            ? '美食'
            : '景點';
    candidates.push({
      id: `local-${Date.now().toString(36)}-${candidates.length}`,
      selected: true,
      targetDayId: defaultDayId,
      title,
      category: cat,
      durationMins: 60,
      cost: 0,
      tags: [],
      note,
    });
  }

  return {
    summary: `已從文字整理出 ${candidates.length} 個候選地點（設定免費 Gemini Key 可看影片＋更精準！）`,
    mode: 'text-local',
    spots: candidates,
  };
}

export async function extractSpotsFromReelOrText(params: {
  input: string;
  config: ReelImporterConfig;
  destinationHint: string;
  currency: CurrencyCode;
  defaultDayId: string;
  onStatus?: (msg: string) => void;
}): Promise<ReelExtractResponse> {
  const trimmed = params.input.trim();
  if (!trimmed) throw new Error('請先貼上 IG Reels 網址、YouTube 連結或貼文內容');

  const urlMatch = trimmed.match(/https?:\/\/[^\s]+/i);
  const detectedUrl = urlMatch ? urlMatch[0] : '';
  const isIg = /instagram\.com/i.test(detectedUrl);
  const isYt = /youtube\.com|youtu\.be/i.test(detectedUrl);

  // Case 1: Instagram Reels / Post URL -> Cloudflare Worker + Apify + Gemini Video
  if (isIg) {
    const workerUrl = params.config.workerUrl.trim().replace(/\/+$/, '');
    if (!workerUrl || !params.config.apifyToken || !params.config.geminiApiKey) {
      throw new Error(
        '請先切到上方「⚙️ 3 步驟設定」填入免費的 Gemini Key、Apify Token 與 Cloudflare Worker 網址（設一次即可永久使用！）'
      );
    }
    params.onStatus?.('🎬 步驟 1/2：雲端正在抓取 Reels 影片並交給 Gemini 觀看與聆聽旁白（約 15～30 秒）…');
    const res = await fetch(workerUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Apify-Token': params.config.apifyToken,
        'X-Gemini-Key': params.config.geminiApiKey,
      },
      body: JSON.stringify({
        url: detectedUrl,
        destinationHint: params.destinationHint,
        currency: params.currency,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      summary?: string;
      mode?: string;
      sourceUrl?: string;
      spots?: unknown;
    };
    if (!res.ok || !json.ok) {
      throw new Error(json.error || `解析失敗 (HTTP ${res.status})`);
    }
    return {
      summary: json.summary || '影片解析完成！請勾選想保留的景點',
      mode: json.mode || 'instagram',
      spots: normalizeExtractedSpots(json.spots, params.defaultDayId, json.sourceUrl || detectedUrl),
    };
  }

  // Case 2: YouTube / YT Shorts URL -> Direct Gemini (works even without Worker/Apify!)
  if (isYt) {
    if (!params.config.geminiApiKey) {
      throw new Error('解析 YouTube 影片請先在「⚙️ 3 步驟設定」填入免費 Gemini API Key！');
    }
    params.onStatus?.('▶️ Gemini 正在觀看這支 YouTube 影片並整理景點清單…');
    return extractDirectViaGemini({
      geminiKey: params.config.geminiApiKey,
      youtubeUrl: detectedUrl,
      destinationHint: params.destinationHint,
      currency: params.currency,
      defaultDayId: params.defaultDayId,
    });
  }

  // Case 3: Plain pasted text / caption
  if (params.config.geminiApiKey) {
    params.onStatus?.('✨ Gemini 正在從文字整理景點清單…');
    return extractDirectViaGemini({
      geminiKey: params.config.geminiApiKey,
      pastedText: trimmed,
      destinationHint: params.destinationHint,
      currency: params.currency,
      defaultDayId: params.defaultDayId,
    });
  }

  return extractSimpleTextKeyless(trimmed, params.defaultDayId);
}

/**
 * Converts selected candidates into real SpotItems and auto-geocodes coordinates via Nominatim.
 */
export async function finalizeCandidatesWithGeocode(
  selected: ExtractedSpotCandidate[],
  destinationHint: string,
  onProgress?: (done: number, total: number) => void
): Promise<Array<{ targetDayId: string; spot: SpotItem }>> {
  const out: Array<{ targetDayId: string; spot: SpotItem }> = [];
  for (let i = 0; i < selected.length; i++) {
    const c = selected[i];
    onProgress?.(i + 1, selected.length);
    let lat: number | undefined;
    let lng: number | undefined;
    let address = c.address;

    const query = c.address || c.localName || `${c.title} ${destinationHint}`.trim();
    if (query) {
      const geo = await geocodePlaceNominatim(query);
      if (geo) {
        lat = geo.lat;
        lng = geo.lng;
        if (!address) address = geo.displayName;
      }
      // Gentle 350ms pause to be polite to free OpenStreetMap Nominatim
      if (i < selected.length - 1) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }

    out.push({
      targetDayId: c.targetDayId,
      spot: {
        id: `reel-${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        title: c.title,
        localName: c.localName,
        category: c.category,
        durationMins: c.durationMins,
        travelMinsAfter: 15,
        transport: c.transport,
        address,
        lat,
        lng,
        cost: c.cost,
        tags: c.tags,
        note: c.note,
        link: c.sourceUrl,
        done: false,
      },
    });
  }
  return out;
}
