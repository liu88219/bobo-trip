/**
 * BoboTrip Reels & YouTube AI Extractor — Cloudflare Worker (Free Tier Ready)
 *
 * 100% Zero-IG-Login, Zero-Base64-CPU-Bloat Streaming Proxy:
 * - IG Reels / Posts -> Apify public scraper -> streams MP4 into Gemini Resumable File API -> Gemini 2.5 Flash
 * - YouTube / YT Shorts -> Direct Gemini 2.5 Flash video URL analysis (no Apify needed)
 * - Zero secrets stored in public code; reads keys from request headers (or optional Worker Secrets)
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Apify-Token, X-Gemini-Key',
  'Access-Control-Max-Age': '86400',
};

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
  });
}

function cleanInstagramUrl(rawUrl) {
  try {
    const u = new URL(rawUrl.trim());
    const parts = u.pathname.split('/').filter(Boolean);
    const idx = parts.findIndex((p) => p === 'reel' || p === 'reels' || p === 'p');
    if (idx >= 0 && parts[idx + 1]) {
      const kind = parts[idx] === 'p' ? 'p' : 'reel';
      return `https://www.instagram.com/${kind}/${parts[idx + 1]}/`;
    }
    return `${u.origin}${u.pathname}`;
  } catch {
    return rawUrl.trim();
  }
}

function buildExtractionPrompt(destinationHint, currency, extraContext) {
  return `你是專業的旅遊行程規劃助手。請仔細觀看這支影片的畫面字幕、看板招牌、並聆聽旁白語音（以及下方補充文案/留言），把影片中明確提到的「所有旅遊景點、餐廳、咖啡廳、逛街店面、汗蒸幕、住宿或體驗活動」逐一整理出來。

旅遊目的地參考：${destinationHint || '依影片實際地點判斷'}
當地幣別參考：${currency || 'KRW'}
${extraContext ? `\n補充貼文資訊：\n${extraContext}\n` : ''}
嚴格規則：
1. 只列出影片畫面、字幕、旁白或文案中「真實出現或提到」的地點，絕對禁止憑空捏造沒出現的店。
2. 若為韓國／日本景點，請盡力補上正確的韓文或日文店名（localName）方便 Naver Map / Google Maps 搜尋；如果不確定就留空字串。
3. category 只能從這 7 個選一個："景點" | "美食" | "咖啡廳" | "購物" | "汗蒸幕" | "住宿" | "交通"。
4. tags 只能從這幾個選（可空陣列）："必去" | "需預約" | "VBP免費" | "雨備" | "SES"。
5. 請只輸出純 JSON，不要加上 markdown 程式碼區塊或額外文字，格式如下：
{
  "summary": "一句話總結這支影片介紹的主題（繁體中文）",
  "spots": [
    {
      "title": "繁體中文地點名稱",
      "localName": "當地語言店名（韓文/日文/英文，沒有可留空）",
      "category": "美食",
      "transport": "區域或地鐵站（如影片沒提可簡寫所在區域）",
      "address": "完整地址（有提到再填，不確定留空）",
      "durationMins": 60,
      "cost": 0,
      "tags": ["必去"],
      "note": "影片中提到的必點、特色、價位或注意事項（繁體中文，1-2 句）"
    }
  ]
}`;
}

function parseJsonLoose(rawText) {
  const s = (rawText || '').trim();
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  const slice = start >= 0 && end > start ? s.slice(start, end + 1) : s;
  return JSON.parse(slice);
}

async function callGemini(geminiKey, parts) {
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash'];
  let lastErr = 'Gemini 回應失敗';
  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        }),
      }
    );
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      lastErr = `Gemini (${model}) HTTP ${res.status}: ${errTxt.slice(0, 200)}`;
      continue;
    }
    const json = await res.json();
    const text = (json?.candidates?.[0]?.content?.parts || [])
      .map((p) => p.text || '')
      .join('');
    if (text) return parseJsonLoose(text);
  }
  throw new Error(lastErr);
}

async function uploadVideoToGemini(geminiKey, videoUrl) {
  const videoRes = await fetch(videoUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  if (!videoRes.ok) {
    throw new Error(`無法下載影片檔 (HTTP ${videoRes.status})`);
  }
  const buf = await videoRes.arrayBuffer();
  if (buf.byteLength === 0) throw new Error('影片檔案為空');
  if (buf.byteLength > 45 * 1024 * 1024) {
    throw new Error('影片超過 45MB，超過免費雲端中繼上限');
  }
  const mimeType = (videoRes.headers.get('content-type') || 'video/mp4').split(';')[0];

  // Step 1: Start resumable upload
  const startRes = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(geminiKey)}`,
    {
      method: 'POST',
      headers: {
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(buf.byteLength),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ file: { display_name: 'bobo_reel.mp4' } }),
    }
  );
  if (!startRes.ok) {
    throw new Error(`Gemini 檔案上傳啟動失敗 (HTTP ${startRes.status})`);
  }
  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!uploadUrl) throw new Error('Gemini 未回傳上傳網址');

  // Step 2: Upload raw binary buffer (zero Base64 CPU overhead!)
  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(buf.byteLength),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: buf,
  });
  if (!uploadRes.ok) {
    throw new Error(`Gemini 影片上傳失敗 (HTTP ${uploadRes.status})`);
  }
  const uploaded = await uploadRes.json();
  const fileObj = uploaded?.file || uploaded;
  const fileName = fileObj?.name;
  let fileUri = fileObj?.uri;
  let state = fileObj?.state;

  // Step 3: Poll until ACTIVE (I/O wait does not consume Worker CPU time)
  for (let i = 0; i < 15 && state !== 'ACTIVE'; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const checkRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${encodeURIComponent(geminiKey)}`
    );
    if (checkRes.ok) {
      const checkJson = await checkRes.json();
      state = checkJson?.state;
      fileUri = checkJson?.uri || fileUri;
      if (state === 'FAILED') throw new Error('Gemini 影片轉碼失敗');
    }
  }
  if (!fileUri) throw new Error('Gemini 影片處理逾時');
  return { fileName, fileUri, mimeType };
}

async function fetchInstagramReelViaApify(apifyToken, cleanUrl) {
  const endpoint = `https://api.apify.com/v2/acts/apify~instagram-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(apifyToken)}&timeout=50&memory=512`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      directUrls: [cleanUrl],
      resultsType: 'details',
      resultsLimit: 1,
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Apify 抓取失敗 (HTTP ${res.status}): ${txt.slice(0, 180)}`);
  }
  const items = await res.json();
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('抓不到這篇貼文（可能是私人帳號或網址無效）');
  }
  return items[0];
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method === 'GET') {
      return jsonRes({ ok: true, service: 'bobo-reel-worker', version: '1.0' });
    }
    if (request.method !== 'POST') {
      return jsonRes({ error: 'Method Not Allowed' }, 405);
    }

    try {
      const body = await request.json();
      const rawUrl = (body?.url || '').trim();
      const destinationHint = body?.destinationHint || '';
      const currency = body?.currency || 'KRW';

      const geminiKey = (request.headers.get('X-Gemini-Key') || env?.GEMINI_API_KEY || '').trim();
      const apifyToken = (request.headers.get('X-Apify-Token') || env?.APIFY_TOKEN || '').trim();

      if (!rawUrl) return jsonRes({ error: '請提供 Reels 或 YouTube 網址' }, 400);
      if (!geminiKey) return jsonRes({ error: '尚未設定 Gemini API Key' }, 400);

      // Case 1: YouTube / YT Shorts -> Direct Gemini multimodal URL
      if (/youtube\.com|youtu\.be/i.test(rawUrl)) {
        const prompt = buildExtractionPrompt(destinationHint, currency, `YouTube 連結：${rawUrl}`);
        const result = await callGemini(geminiKey, [
          { file_data: { file_uri: rawUrl } },
          { text: prompt },
        ]);
        return jsonRes({ ok: true, platform: 'youtube', mode: 'video', ...result });
      }

      // Case 2: Instagram Reels / Posts -> Apify + Gemini Video File API
      if (/instagram\.com/i.test(rawUrl)) {
        if (!apifyToken) {
          return jsonRes({ error: '解析 IG Reels 需要先填入免費 Apify API Token' }, 400);
        }
        const cleanUrl = cleanInstagramUrl(rawUrl);
        const item = await fetchInstagramReelViaApify(apifyToken, cleanUrl);
        const videoUrl = item.videoUrl || item.video_url || '';
        const caption = item.caption || '';
        const locationName = item.locationName || '';
        const comments = Array.isArray(item.latestComments)
          ? item.latestComments
              .slice(0, 5)
              .map((c) => c?.text || '')
              .filter(Boolean)
              .join('\n')
          : '';
        const extraContext = [
          locationName ? `貼文地點標籤：${locationName}` : '',
          caption ? `貼文文案：${caption}` : '',
          comments ? `熱門留言：\n${comments}` : '',
        ]
          .filter(Boolean)
          .join('\n');

        const prompt = buildExtractionPrompt(destinationHint, currency, extraContext);

        if (videoUrl) {
          const uploaded = await uploadVideoToGemini(geminiKey, videoUrl);
          try {
            const result = await callGemini(geminiKey, [
              { file_data: { mime_type: uploaded.mimeType, file_uri: uploaded.fileUri } },
              { text: prompt },
            ]);
            return jsonRes({
              ok: true,
              platform: 'instagram',
              mode: 'video+caption',
              sourceUrl: cleanUrl,
              ...result,
            });
          } finally {
            // Cleanup temporary uploaded file asynchronously
            fetch(
              `https://generativelanguage.googleapis.com/v1beta/${uploaded.fileName}?key=${encodeURIComponent(geminiKey)}`,
              { method: 'DELETE' }
            ).catch(() => {});
          }
        }

        // Photo post or caption-only fallback
        if (!extraContext) {
          return jsonRes({ error: '這篇貼文不含影片也沒有文案內容' }, 422);
        }
        const result = await callGemini(geminiKey, [{ text: prompt }]);
        return jsonRes({
          ok: true,
          platform: 'instagram',
          mode: 'caption-only',
          sourceUrl: cleanUrl,
          ...result,
        });
      }

      return jsonRes({ error: '目前支援 Instagram Reels/貼文 或 YouTube 連結喔！' }, 400);
    } catch (err) {
      return jsonRes(
        { error: err instanceof Error ? err.message : '解析過程發生未知錯誤' },
        500
      );
    }
  },
};
