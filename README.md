# BoboTrip ✈️🧸 Quokka & BOBO 的旅遊行程規劃 PWA

專為手機瀏覽器與 iPhone「加入主畫面」打造的韓系 Dinotaeng（Quokka & BOBO & Marsh）簡約奶油風旅遊行程規劃 Web App。

- 🌐 **線上網址**：https://liu88219.github.io/bobo-trip/

## ✨ 核心功能

1. **🗓️ 每日時間軸 ＆ 自動推算時刻**
   - 支援多趟旅程管理、每日時間軸、自訂固定時間（班機／訂位／表演）與自動推算停留及交通間隔。
   - 一鍵上下調整順序、跨天搬移、分類與標籤篩選（`必去` / `VBP免費` / `需預約` / `雨備` / `SES`）、獨立雨天備案池。
2. **🗺️ 奶油風互動路線地圖（Leaflet + OpenStreetMap）**
   - 免費免金鑰奶油色調地圖、當日編號大頭針（`1 → 2 → 3`）與焦糖虛線動線、距離計算與一鍵順路排序。
   - 每個景點一鍵開啟 **Naver Map / Google Maps / Apple 地圖**，並支援一鍵開啟當日 Google Maps 多點路線。
3. **✈️ 航班、住宿、司機大字卡 ＆ 離線憑證照片牆**
   - 集中管理去回程航班（含即時動態查詢）、住宿資訊，以及**全螢幕計程車司機大字卡**（離線可用）。
   - 支援上傳 QR Code／訂單截圖，自動壓縮存於本機 IndexedDB 與雲端分片。
4. **🧳 行前打包清單 ＆ 必買伴手禮清單**
   - 依分類管理行前預約、證件、保暖裝備與必買商品（自動換算台幣）。
5. **💰 多幣別預算 ＆ SplitMates 旅伴分帳串聯**
   - 即時匯率刷新、自動統計整趟每人預估旅費與分類占比。
   - 內建一鍵綁定 [SplitMates](https://liu88219.github.io/split-mates/) 分帳群組連結，並快捷串聯 [BoboTalk](https://liu88219.github.io/bobo-travel-talk/) 與 [BoboPocket](https://liu88219.github.io/bobo-pocket/)。
6. **☁️ 跨瀏覽器加密同步 ＆ 精簡短連結分享**
   - 通行碼 SHA-256 衍生金鑰 ＋ PBKDF2 / AES-GCM 加密 → `textdb.online` ＋ `textdb.dev` 雙永久 KV ＋ `ntfy.sh` 即時喚醒。
   - 支援旅伴共編短連結、唯讀檢視連結、QR Code、LINE 純文字行程表、`.ics` 行事曆匯出、`.json` 備份與本機歷史快照救援。

## 🛠️ 本機開發

```bash
npm install
npm test
npm run build
```
