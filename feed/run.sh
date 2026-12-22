#!/bin/bash
# 雲端定時：重算強平地圖、熱圖、觀察名單；檢查沒過就沿用網站上現有的資料。
set -u
PAGES_URL="https://${GITHUB_REPOSITORY_OWNER}.github.io/${GITHUB_REPOSITORY#*/}"   # 網址跟著 repo 走，改名也不用改程式
rm -rf out && mkdir -p out && cp -r site/. out/
python3 feed/stamp_sw.py out || exit 1
for try in 1 2; do
  rm -rf new; timeout 600 python3 feed/okx_feed.py new > feed.log 2>&1
  if [ -s new/meta.json ] && [ "$(wc -l < new/hot.csv)" -gt 1 ] && [ "$(wc -l < new/candles.csv)" -gt 100 ]; then
    python3 feed/verify_feed.py new > verify.txt 2>&1
    if ! grep -q "^BAD\|Traceback" verify.txt; then mkdir -p out/data && cp new/* out/data/ && echo "OK $(cat new/meta.json)"; exit 0; fi
    echo "verify failed:"; grep "^BAD\|Error" verify.txt
  else
    echo "feed failed:"; tail -15 feed.log
  fi
done
echo "KEEP OLD DATA"
mkdir -p out/data
for f in meta.json hot.csv mtf.csv liqsheet.csv liqmap.csv candles.csv heat.csv liqreal.csv lsr.csv coins.csv; do
  curl -sfL -o "out/data/$f" "${PAGES_URL}/data/$f" || echo "no old $f"
done
