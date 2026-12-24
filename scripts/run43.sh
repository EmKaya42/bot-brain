#!/bin/sh
# Runs backtest variants on all 43 past periods (ARASTIRMA.md), 4 at a time, on a frozen copy of the code, so the repo can change meanwhile.
# Work folder = the data folder (bt). usage: cd <bt> && sh /home/user/bot-brain/scripts/run43.sh <new folder> <base> <variants…>   (without the Pq/Nq prefix: s20 xs …)
# Then: python3 -I /home/user/bot-brain/scripts/sum43.py <folder> <base>
# ONLY=<regex> runs a part of the periods (e.g. ONLY='bn/h') · JOBS=<file> another list of periods (r39/jobs_p.txt: all with money flow, Research 79) · EQ=1 also writes the hourly equity curves to <folder>/eq
set -e
R=$(cd "$(dirname "$0")/.." && pwd); O=$1; shift
J=${JOBS:-r39/jobs_n.txt}; [ -e "$J" ] || { echo "$J yok: bt klasöründen çalıştır"; exit 1; }
mkdir -p "$O/eq"; rm -rf "$O/lib"; cp -r "$R/lib" "$O/lib"; rm -f "$O/done"
[ -d "$R/node_modules" ] && ln -sfn "$R/node_modules" "$O/node_modules"
sed "s#from '\.\./lib/#from './lib/#" "$R/scripts/backtest.mjs" > "$O/bt.mjs"
export O V="$*" EQ
grep -E "${ONLY:-.}" "$J" | xargs -P 4 -L 1 sh -c 'S=$0 OF=$1 D=$2 F=$3 P=$4; B=$(basename $S); A=; for v in $V; do A="$A $P$v"; done
  [ -n "$EQ" ] && export EQOUT=$O/eq/${B}_$OF; FNG=$F DAYS=$D OFFSET=$OF NOHALF=1 node $O/bt.mjs $S $A > $O/n_${B}_$OF.txt 2>&1 || echo "HATA $B $OF"'
touch "$O/done"
