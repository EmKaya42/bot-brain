"""SAAT (set by scripts/test/hepsi.mjs, see agsiz.mjs): what the machine's own clock says in these tests, as a day or as an offset in ms."""
import os
import time
from datetime import datetime, timezone

if os.environ.get('SAAT'):
    _real, _say = time.time, os.environ['SAAT']
    try:
        _off = float(_say) / 1000
    except ValueError:
        _off = datetime.fromisoformat(_say).replace(tzinfo=timezone.utc).timestamp() - _real()
    os.environ['SAAT'] = str(_off * 1000)        # the programs a test starts get the same clock
    time.time = lambda: _real() + _off
