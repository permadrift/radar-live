# Permadrift Radar

加密貨幣盤面雷達（即時網頁版）。

網址：見右側 About／Deployments。

- K 線、現價：瀏覽器直接連 OKX 公開行情，每秒更新；1 分到季線共 16 種時區，全部加密貨幣 USDT 永續。
- 強平地圖、熱圖、觀察名單、多時區訊號：GitHub Actions 定時重算（約每 10 分鐘一輪，每輪自己啟動下一輪；`watchdog.yml` 巡邏，斷了會重新啟動）（`feed/okx_feed.py`），檢查沒過就沿用舊資料。
- 只用公開行情，不下單、沒有任何金鑰。

## 放到桌面
- iPhone：Safari 開網址 → 分享 → 加入主畫面。
- Android：Chrome → ⋮ → 加到主畫面／安裝應用程式。
- 電腦：Chrome／Edge 網址列右邊的「安裝」圖示。

## 檔案
- `site/`：網頁（由研究 repo 的 `dash_feed/build_live_site.py` 從 `radar_app` 產生，`live.js`、`sw.js`、`manifest.webmanifest`、`icons/` 在這裡維護）。
- `feed/`：資料程式與檢查。
- `.github/workflows/`：`update.yml` 接力更新、`watchdog.yml` 巡邏。要停止更新，兩個都要停用。
