c=$1; f=/tmp/claude-0/s/472949100093/scratchpad/r65/cm/$c.csv; [ -s "$f" ] && exit 0
code=$(curl -sS -m 60 --retry 2 -o "$f.tmp" -w '%{http_code}' "https://raw.githubusercontent.com/coinmetrics/data/master/csv/$c.csv" 2>/dev/null); [ "$code" = 200 ] && mv "$f.tmp" "$f" || { rm -f "$f.tmp"; echo "$c $code" >> /tmp/claude-0/s/472949100093/scratchpad/r65/miss.txt; }
