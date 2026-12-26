#!/bin/sh
# Research 103, check of the method: every single trade of OKX's perpetuals between 00:03 and 00:21 UTC on the given days (their daily files, 150-350 MB each, are read through and not kept)
# usage: sh islem.sh <new folder> <yyyymmdd> …      one <yyyymmdd>.csv per day: instrument,trade id,taker side,price,size,ms,source
out=$1; shift; mkdir -p "$out"
for d in "$@"; do
  [ -s "$out/$d.csv" ] && continue
  D=$(echo "$d" | sed 's/\(....\)\(..\)\(..\)/\1-\2-\3/'); T=$(date -u -d "$D 00:00:00" +%s); p=$(seq $(( (T + 180) / 100 )) $(( (T + 1260) / 100 )) | paste -sd'|')
  curl -sS --fail --retry 3 --max-time 900 "https://www.okx.com/cdn/okex/traderecords/trades/daily/$d/allswap-trades-$D.zip" | python3 -I -c '
import sys, zlib, struct
f, o = sys.stdin.buffer, sys.stdout.buffer; h = f.read(30); n, m = struct.unpack("<HH", h[26:30]); f.read(n + m); z = zlib.decompressobj(-15)
while not z.eof:
    b = f.read(1 << 20)
    if not b: sys.exit("file ended too early")
    o.write(z.decompress(b))
while f.read(1 << 20): pass' | LC_ALL=C grep -E ",($p)[0-9]{5}([^0-9]|\$)" > "$out/$d.tmp" && mv "$out/$d.tmp" "$out/$d.csv"
  echo "$d $(cat "$out/$d.csv" 2>/dev/null | wc -l) rows $(date -u +%H:%M:%S)"   # until 2025 the time is the last column
done
