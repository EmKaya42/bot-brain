"""The real server function (api/pump.py) on a pipe instead of a network, for scripts/test/pumpbot.mjs: the made-up market of test_days behind it, and the
clock of whoever asks. One JSON line in: {"now": seconds, "method", "path", "headers": {...}, "body": base64}, one out: {"status", "headers", "body": base64}.
Run: python3 -m pumpbot.tests.sunucu <seed> <days> [how often a source is silent]"""
import base64
import importlib.util
import io
import json
import pathlib
import sys
import time

from .test_days import DAY0, Market


class Wire:
    """stands in for a connection: the request can be read from it, the answer is collected"""
    def __init__(self, raw):
        self.raw, self.out = raw, b''

    def makefile(self, *a, **k):
        return io.BytesIO(self.raw)

    def sendall(self, b):
        self.out += bytes(b)


def load():
    spec = importlib.util.spec_from_file_location('api_pump', pathlib.Path(__file__).parents[2] / 'api' / 'pump.py')
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    m.handler.log_message = lambda *a: None
    return m


def ask(api, method, path, headers, body):
    """the answer of the function to one request: (status, headers, body)"""
    head = f'{method} {path} HTTP/1.1\r\n' + ''.join(f'{k}: {v}\r\n' for k, v in {'Host': 'x', 'Connection': 'close', 'Content-Length': len(body), **headers}.items())
    w = Wire(head.encode() + b'\r\n' + body)
    api.handler(w, ('127.0.0.1', 1), None)
    top, _, rest = w.out.partition(b'\r\n\r\n')
    first, *lines = top.decode().split('\r\n')
    return int(first.split(' ')[1]), dict(x.split(': ', 1) for x in lines), rest


if __name__ == '__main__':
    api, src = load(), Market(int(sys.argv[1]), int(sys.argv[2]), float(sys.argv[3]) if len(sys.argv) > 3 else 0.0)
    api.LiveSource = lambda end: src
    assert src.now == DAY0
    for line in sys.stdin:
        q = json.loads(line)
        src.now, src.busy = q['now'], 0
        time.time = lambda: src.now
        code, heads, body = ask(api, q['method'], q['path'], q['headers'], base64.b64decode(q['body']))
        print(json.dumps({'status': code, 'headers': heads, 'body': base64.b64encode(body).decode()}), flush=True)
