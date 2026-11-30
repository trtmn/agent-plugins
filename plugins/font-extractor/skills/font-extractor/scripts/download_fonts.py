#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""
Discover and download font files for a web page, safely.

Everything fetched from the page (HTML, CSS, JS) is untrusted. This script:
  * only follows http(s) URLs (including redirects; every hop is re-checked),
  * refuses hosts that resolve to loopback/private/link-local/reserved
    addresses and connects to the address it validated,
  * only writes inside the output folder, with sanitised file names,
  * keeps a download only if its magic bytes say it is a real font file.

Usage:
    uv run download_fonts.py <output-dir> <page-url> [--scan-js] [--font-url URL ...] [--font-urls-from FILE]
    uv run download_fonts.py <output-dir> --css-file fixture.css --base-url https://example.com/ --dry-run
"""

import argparse
import hashlib
import http.client
import ipaddress
import re
import socket
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

FONT_EXTENSIONS = {".woff2", ".woff", ".ttf", ".otf", ".eot"}
MAX_TEXT_BYTES = 5 * 1024 * 1024
MAX_FONT_BYTES = 25 * 1024 * 1024
MAX_REDIRECTS = 5
TIMEOUT = 20
USER_AGENT = "Mozilla/5.0 (font-extractor)"


class Blocked(Exception):
    """A URL was refused by the safety policy."""


# --- URL / host policy ------------------------------------------------------


def _resolve_public(host: str, port: int) -> list[str]:
    """Resolve host and return its addresses; raise Blocked if any is non-public."""
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as e:
        raise Blocked(f"cannot resolve {host}: {e}") from e
    addrs = []
    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split("%")[0])
        if not ip.is_global or ip.is_multicast:
            raise Blocked(f"{host} resolves to non-public address {ip}")
        addrs.append(str(ip))
    if not addrs:
        raise Blocked(f"{host} did not resolve")
    return addrs


def check_url(url: str) -> urllib.parse.SplitResult:
    parts = urllib.parse.urlsplit(url)
    if parts.scheme not in ("http", "https"):
        raise Blocked(f"scheme not allowed: {parts.scheme or '(none)'}")
    if not parts.hostname:
        raise Blocked("missing host")
    if parts.username or parts.password:
        raise Blocked("credentials in URL not allowed")
    _resolve_public(
        parts.hostname, parts.port or (443 if parts.scheme == "https" else 80)
    )
    return parts


# Connections that dial the address we validated (closes the DNS-rebinding gap).


def _pinned_connect(conn, host: str, port: int):
    last = None
    for addr in _resolve_public(host, port):
        try:
            return socket.create_connection((addr, port), conn.timeout)
        except OSError as e:
            last = e
    raise Blocked(f"cannot connect to {host}: {last}")


class _PinnedHTTP(http.client.HTTPConnection):
    def connect(self):
        self.sock = _pinned_connect(self, self.host, self.port)


class _PinnedHTTPS(http.client.HTTPSConnection):
    def connect(self):
        sock = _pinned_connect(self, self.host, self.port)
        ctx = ssl.create_default_context()
        self.sock = ctx.wrap_socket(sock, server_hostname=self.host)


class _HTTPHandler(urllib.request.HTTPHandler):
    def http_open(self, req):
        return self.do_open(_PinnedHTTP, req)


class _HTTPSHandler(urllib.request.HTTPSHandler):
    def https_open(self, req):
        return self.do_open(_PinnedHTTPS, req)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


_opener = urllib.request.build_opener(_HTTPHandler, _HTTPSHandler, _NoRedirect)


def fetch(url: str, max_bytes: int, referer: str | None = None) -> tuple[bytes, str]:
    """GET url, validating every redirect hop. Returns (body, final_url)."""
    for _ in range(MAX_REDIRECTS + 1):
        check_url(url)
        headers = {"User-Agent": USER_AGENT}
        if referer:
            headers["Referer"] = referer
        req = urllib.request.Request(url, headers=headers)
        try:
            resp = _opener.open(req, timeout=TIMEOUT)
        except urllib.error.HTTPError as e:
            if e.code in (301, 302, 303, 307, 308) and e.headers.get("Location"):
                url = urllib.parse.urljoin(url, e.headers["Location"])
                continue
            raise
        with resp:
            body = resp.read(max_bytes + 1)
        if len(body) > max_bytes:
            raise Blocked(f"response larger than {max_bytes} bytes")
        return body, url
    raise Blocked("too many redirects")


# --- Discovery --------------------------------------------------------------

_URL_RE = re.compile(r"""url\(\s*(['"]?)(.*?)\1\s*\)""", re.IGNORECASE | re.DOTALL)
_FONT_URL_RE = re.compile(
    r"""["'(]([^"'()\s]+\.(?:woff2|woff|ttf|otf|eot)(?:\?[^"'()\s]*)?)["')]""",
    re.IGNORECASE,
)
_LINK_RE = re.compile(r"<link\b[^>]*>", re.IGNORECASE)
_STYLE_RE = re.compile(r"<style\b[^>]*>(.*?)</style>", re.IGNORECASE | re.DOTALL)
_SCRIPT_SRC_RE = re.compile(r"""<script\b[^>]*\bsrc=["']([^"']+)["']""", re.IGNORECASE)
_ATTR_RE = r"""\b{}\s*=\s*["']([^"']*)["']"""


def _attr(tag: str, name: str) -> str | None:
    m = re.search(_ATTR_RE.format(name), tag, re.IGNORECASE)
    return m.group(1) if m else None


def font_urls_from_css(css: str, base: str) -> list[str]:
    """url() values inside @font-face blocks only."""
    out = []
    for block in re.findall(r"@font-face\s*\{(.*?)\}", css, re.IGNORECASE | re.DOTALL):
        for m in _URL_RE.finditer(block):
            ref = m.group(2).strip()
            if ref and not ref.lower().startswith("data:"):
                out.append(urllib.parse.urljoin(base, ref))
    return out


def font_urls_from_js(js: str, base: str) -> list[str]:
    return [urllib.parse.urljoin(base, m) for m in _FONT_URL_RE.findall(js)]


def discover(page_url: str, scan_js: bool) -> list[str]:
    html_bytes, final = fetch(page_url, MAX_TEXT_BYTES)
    html = html_bytes.decode("utf-8", "replace")
    found: list[str] = []
    css_urls, js_urls = [], []
    for tag in _LINK_RE.findall(html):
        href = _attr(tag, "href")
        if not href:
            continue
        rel = (_attr(tag, "rel") or "").lower()
        absu = urllib.parse.urljoin(final, href)
        if "stylesheet" in rel:
            css_urls.append(absu)
        elif "preload" in rel and (_attr(tag, "as") or "").lower() == "font":
            found.append(absu)
    for css in _STYLE_RE.findall(html):
        found += font_urls_from_css(css, final)
    for css_url in css_urls:
        try:
            body, css_final = fetch(css_url, MAX_TEXT_BYTES, referer=final)
        except (Blocked, urllib.error.URLError, OSError) as e:
            print(f"skip stylesheet {css_url}: {e}", file=sys.stderr)
            continue
        found += font_urls_from_css(body.decode("utf-8", "replace"), css_final)
    if scan_js or not found:
        js_urls = [urllib.parse.urljoin(final, m) for m in _SCRIPT_SRC_RE.findall(html)]
        for js_url in js_urls:
            try:
                body, js_final = fetch(js_url, MAX_TEXT_BYTES, referer=final)
            except (Blocked, urllib.error.URLError, OSError) as e:
                print(f"skip script {js_url}: {e}", file=sys.stderr)
                continue
            found += font_urls_from_js(body.decode("utf-8", "replace"), js_final)
    return found


# --- Validation / saving ----------------------------------------------------


def font_kind(data: bytes) -> str | None:
    """Return a file extension if the bytes are a real font, else None."""
    if data[:4] == b"wOF2":
        return ".woff2"
    if data[:4] == b"wOFF":
        return ".woff"
    if data[:4] == b"OTTO":
        return ".otf"
    if data[:4] in (b"\x00\x01\x00\x00", b"true", b"ttcf"):
        return ".ttf"
    if len(data) > 36 and data[34:36] == b"LP":
        return ".eot"
    return None


def safe_filename(url: str, ext: str) -> str:
    """Sanitised basename from the URL path (mirrors organize_fonts.py rules)."""
    base = urllib.parse.unquote(urllib.parse.urlsplit(url).path).rsplit("/", 1)[-1]
    stem = Path(base.replace("\\", "/").rsplit("/", 1)[-1]).stem
    stem = re.sub(r"[^A-Za-z0-9._-]", "_", stem).strip().strip(".")[:80]
    return (stem or "font") + ext


def save(data: bytes, url: str, out_dir: Path, taken: set[str]) -> Path:
    ext = font_kind(data)
    if ext is None:
        raise Blocked("not a font file (magic bytes)")
    name = safe_filename(url, ext)
    if name in taken or (out_dir / name).exists():
        stem, suffix = name[: -len(ext)], ext
        name = f"{stem}-{hashlib.sha256(url.encode()).hexdigest()[:8]}{suffix}"
    dest = (out_dir / name).resolve()
    if dest.parent != out_dir.resolve():
        raise Blocked(f"refusing to write outside output folder: {name}")
    with open(dest, "xb") as fh:  # 'x': never overwrite or follow an existing path
        fh.write(data)
    taken.add(name)
    return dest


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("output_dir", type=Path, help="folder to save fonts into")
    ap.add_argument("page_url", nargs="?", help="page to scan for fonts")
    ap.add_argument("--scan-js", action="store_true", help="also scan <script> bundles")
    ap.add_argument(
        "--font-url", action="append", default=[], help="extra font URL (repeatable)"
    )
    ap.add_argument(
        "--css-file",
        type=Path,
        help="local CSS file to extract @font-face URLs from (testing)",
    )
    ap.add_argument(
        "--font-urls-from",
        type=Path,
        help="file with one font URL per line (use for page-discovered URLs)",
    )
    ap.add_argument("--base-url", help="base URL for --css-file")
    ap.add_argument(
        "--dry-run", action="store_true", help="list candidate URLs; download nothing"
    )
    args = ap.parse_args()

    candidates: list[str] = list(args.font_url)
    if args.font_urls_from:
        try:
            lines = args.font_urls_from.read_text(errors="replace").splitlines()
        except OSError as e:
            print(f"error: cannot read {args.font_urls_from}: {e}", file=sys.stderr)
            return 1
        candidates += [ln.strip() for ln in lines if ln.strip()]
    page = args.page_url
    if args.css_file:
        if page and not args.base_url:
            args.base_url = page
        candidates += font_urls_from_css(
            args.css_file.read_text(errors="replace"),
            args.base_url or "https://invalid.example/",
        )
    elif page:
        try:
            candidates += discover(page, args.scan_js)
        except (Blocked, urllib.error.URLError, OSError) as e:
            print(f"error: cannot read page: {e}", file=sys.stderr)
            return 1
    elif not candidates:
        ap.error("give a page URL, --font-url, --font-urls-from, or --css-file")

    unique = list(dict.fromkeys(candidates))
    referer = (
        page
        if page and urllib.parse.urlsplit(page).scheme in ("http", "https")
        else None
    )
    print(f"{len(unique)} candidate font URL(s)")
    if args.dry_run:
        for u in unique:
            try:
                check_url(u)
                tag = "ok"
            except Blocked as e:
                tag = f"REJECTED ({e})"
            print(f"  {u}  [{tag}]")
        return 0

    out_dir = args.output_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    taken: set[str] = set()
    saved = 0
    for u in unique:
        try:
            data, final = fetch(u, MAX_FONT_BYTES, referer=referer)
            dest = save(data, final, out_dir, taken)
        except (Blocked, urllib.error.URLError, OSError) as e:
            print(f"  skipped {u}: {e}", file=sys.stderr)
            continue
        saved += 1
        print(f"  saved {dest.name} ({len(data)} bytes)")
    print(f"Downloaded {saved} of {len(unique)} font file(s) into {out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
