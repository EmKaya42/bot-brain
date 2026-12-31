"""Minimal JSON over HTTPS (standard library only, so the Vercel function needs no dependencies)."""
import json
import urllib.request
import urllib.error

from . import config

HEADERS = {'User-Agent': 'Mozilla/5.0 (paper-bot)', 'Accept': 'application/json'}


class HttpError(Exception):
    said = ''                        # the beginning of the text that came with a refusal


def _refused(e, url):
    x = HttpError(f'{e.code} {url.split("?")[0]}')
    try:
        x.said = e.read(300).decode('utf-8', 'replace')
    except Exception:  # the connection was cut
        pass
    return x


def get_json(url: str, headers: dict | None = None, timeout: float | None = None):
    req = urllib.request.Request(url, headers={**HEADERS, **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout or config.HTTP_TIMEOUT_S) as r:
            return json.loads(r.read().decode('utf-8') or 'null')
    except urllib.error.HTTPError as e:
        raise _refused(e, url) from None
    except Exception as e:  # timeouts, DNS, bad JSON
        raise HttpError(f'{type(e).__name__} {url.split("?")[0]}') from None


def post_json(url: str, body: dict, timeout: float | None = None):
    data = json.dumps(body).encode('utf-8')
    req = urllib.request.Request(url, data=data, headers={**HEADERS, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=timeout or config.HTTP_TIMEOUT_S) as r:
            return json.loads(r.read().decode('utf-8') or 'null')
    except urllib.error.HTTPError as e:
        raise HttpError(f'{e.code} {url.split("?")[0]}') from None
    except Exception as e:
        raise HttpError(f'{type(e).__name__} {url.split("?")[0]}') from None
