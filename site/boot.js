// 開頁前先套用白天／夜晚，避免閃一下
try { if (localStorage.getItem('radar.mode') === '"day"') document.documentElement.dataset.mode = 'day'; } catch (e) {}
window.RADAR_LIVE = true;   // 即時版：任何幣都直接向 OKX 要 K 線
if (!/iPhone|iPad|Mac OS X|Macintosh/.test(navigator.userAgent)) document.documentElement.dataset.os = 'other';   // 蘋果裝置用內建的 SF／蘋方，其他用 Inter／思源黑體
