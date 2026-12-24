// 開頁前先套用白天／夜晚，避免閃一下
try { if (localStorage.getItem('radar.mode') === '"day"') document.documentElement.dataset.mode = 'day'; } catch (e) {}
window.RADAR_LIVE = true;   // 即時版：任何幣都直接向 OKX 要 K 線
if (!/iPhone|iPad|Mac OS X|Macintosh/.test(navigator.userAgent)) {
  document.documentElement.dataset.os = 'other';
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'fonts/fonts.css'; document.head.append(l);   // 字體放在自己網站，不連 Google；背景下載，不擋畫面
}   // 蘋果裝置用內建的 SF／蘋方，其他用 Inter／思源黑體
