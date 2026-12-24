"""All tests of the pump bot without pytest: python3 -m pumpbot.tests [part of a name]. Exit code 1 when one fails."""
import importlib
import pathlib
import sys
import traceback

only = sys.argv[1] if len(sys.argv) > 1 else ''
n = bad = 0
for f in sorted(pathlib.Path(__file__).parent.glob('test_*.py')):
    m = importlib.import_module('pumpbot.tests.' + f.stem)
    for name, fn in list(vars(m).items()):
        if not name.startswith('test_') or not callable(fn) or fn.__module__ != m.__name__ or only not in name:
            continue
        n += 1
        try:
            fn()
        except Exception:
            bad += 1
            print(f'  HATA   {f.stem}.{name}\n{traceback.format_exc()}')
print(f'pump: {n} durum, {bad} hata')
sys.exit(1 if bad or not n else 0)
