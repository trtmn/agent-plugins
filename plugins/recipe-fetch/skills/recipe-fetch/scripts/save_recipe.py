#!/usr/bin/env python3
"""Safely save a recipe note and its image into an Obsidian vault.

Page-controlled values (title, image URL, ingredients, ...) are never taken
from the command line. extract_jsonld.py writes them to a private JSON file;
this script reads that file (--data) and renders the note itself.

Usage:
    save_recipe.py check --vault NAME --data FILE
    save_recipe.py image --vault NAME --data FILE
    save_recipe.py write --vault NAME --data FILE [--tags Dessert,Chocolate]

--vault is the vault folder name under the iCloud Obsidian directory
(letters, digits, space, . _ -). The RECIPE_VAULT_ROOT env var, if set, is
used as the full vault path instead (useful for tests).

Exit codes: 0 ok, 1 failed (image rejected / bad input), 3 note already exists.
"""

import argparse
import hashlib
import html
import http.client
import ipaddress
import json
import os
import re
import shutil
import socket
import ssl
import subprocess
import sys
import tempfile
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ICLOUD_OBSIDIAN = Path.home() / "Library/Mobile Documents/iCloud~md~obsidian/Documents"
UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)
MAX_IMAGE_BYTES = 15 * 1024 * 1024
MAX_NAME_LEN = 120
VAULT_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9 ._-]{0,99}")
TAG_RE = re.compile(r"[A-Za-z][A-Za-z0-9]{0,30}")


def safe_name(title: str) -> str:
    """Turn an untrusted title into a single, safe filename stem."""
    name = unicodedata.normalize("NFC", title)
    name = re.sub(r"[/\\:]", "-", name)
    name = "".join(c for c in name if unicodedata.category(c) not in ("Cc", "Cf", "Cs"))
    name = re.sub(r'[*?"<>|#^\[\]]', "", name)
    name = re.sub(r"\s+", " ", name).strip()
    name = name.lstrip(". -").rstrip(". ")
    name = name[:MAX_NAME_LEN].rstrip(". ")
    return name or "Untitled Recipe"


def slugify(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")
    return slug[:80].strip("-") or "recipe"


def vault_root(vault: str) -> Path:
    override = os.environ.get("RECIPE_VAULT_ROOT")
    if override:
        root = Path(override).expanduser()
    else:
        if not VAULT_RE.fullmatch(vault) or ".." in vault:
            sys.exit("Invalid --vault name")
        root = ICLOUD_OBSIDIAN / vault
    root = root.resolve()
    if not root.is_dir():
        sys.exit(f"Vault not found: {root}")
    return root


def contained(path: Path, folder: Path) -> Path:
    """Return the resolved path, ensuring it sits directly inside folder."""
    resolved = path.resolve()
    if resolved.parent != folder.resolve():
        sys.exit(f"Refusing path outside {folder}: {resolved}")
    return resolved


def note_path(root: Path, title: str) -> Path:
    folder = root / "Recipes"
    folder.mkdir(parents=True, exist_ok=True)
    return contained(folder / f"{safe_name(title)}.md", folder)


def load_data(arg: str) -> dict:
    """Load the JSON file written by extract_jsonld.py (must live in a temp dir)."""
    path = Path(arg).resolve()
    roots = {Path(tempfile.gettempdir()).resolve(), Path("/tmp").resolve()}
    if not roots & set(path.parents) or path.suffix != ".json" or not path.is_file():
        sys.exit("--data must be a .json file inside the system temp directory")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        sys.exit(f"Cannot read --data: {e}")
    if not isinstance(data, dict) or not isinstance(data.get("name"), str):
        sys.exit("--data has no recipe name")
    return data


def clean(text) -> str:
    return re.sub(r"\s+", " ", html.unescape(str(text))).strip()


# ---------- image download ----------


def is_public(ip_text: str) -> bool:
    ip = ipaddress.ip_address(ip_text.split("%")[0])
    return ip.is_global and not (
        ip.is_loopback
        or ip.is_private
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def pinned_socket(host: str, port: int, timeout) -> socket.socket:
    """Resolve once, require every address to be public, connect to a checked IP."""
    infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    if not infos:
        raise ValueError(f"cannot resolve {host}")
    for info in infos:
        if not is_public(info[4][0]):
            raise ValueError(f"refusing non-public address {info[4][0]} for {host}")
    last = None
    for family, stype, proto, _, sockaddr in infos:
        sock = socket.socket(family, stype, proto)
        sock.settimeout(timeout)
        try:
            sock.connect(sockaddr)
            return sock
        except OSError as e:
            last = e
            sock.close()
    raise last or OSError("connect failed")


class PinnedHTTPConnection(http.client.HTTPConnection):
    def connect(self):
        self.sock = pinned_socket(self.host, self.port, self.timeout)


class PinnedHTTPSConnection(http.client.HTTPSConnection):
    def connect(self):
        sock = pinned_socket(self.host, self.port, self.timeout)
        # SNI, Host header and certificate verification stay on the hostname.
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)


class PinnedHTTPHandler(urllib.request.HTTPHandler):
    def http_open(self, req):
        return self.do_open(PinnedHTTPConnection, req)


class PinnedHTTPSHandler(urllib.request.HTTPSHandler):
    def https_open(self, req):
        return self.do_open(
            PinnedHTTPSConnection, req, context=ssl.create_default_context()
        )


def check_url(url: str) -> None:
    parts = urllib.parse.urlsplit(url)
    if parts.scheme not in ("http", "https"):
        raise ValueError(f"refusing scheme {parts.scheme!r}")
    if not parts.hostname:
        raise ValueError("missing host")


class SafeRedirect(urllib.request.HTTPRedirectHandler):
    # Each hop opens a new pinned connection, so the address check repeats per hop.
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_url(urllib.parse.urljoin(req.full_url, newurl))
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def build_opener():
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({}),  # ignore env proxies
        SafeRedirect,
        PinnedHTTPHandler,
        PinnedHTTPSHandler,
    )


def sniff(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    return None


def sniff_file(path: Path) -> str | None:
    with path.open("rb") as f:
        return sniff(f.read(16))


def place(src: Path, folder: Path, slug: str, ext: str) -> Path:
    """Move src into folder without ever overwriting an existing file."""
    digest = hashlib.sha256(src.read_bytes()).hexdigest()[:8]
    for stem in (slug, f"{slug}-{digest}"):
        final = contained(folder / f"{stem}.{ext}", folder)
        try:
            os.link(src, final)  # fails if final exists
        except FileExistsError:
            continue
        src.unlink()
        return final
    raise ValueError("an image with this name already exists")


def cmd_image(args) -> int:
    root = vault_root(args.vault)
    data = load_data(args.data)
    url = data.get("image")
    if not isinstance(url, str) or not url:
        print("No image URL in data", file=sys.stderr)
        return 1
    folder = root / "Files" / "recipes"
    folder.mkdir(parents=True, exist_ok=True)
    slug = slugify(safe_name(data["name"]))
    tmp = contained(folder / f".{slug}.download", folder)
    conv = contained(folder / f".{slug}.convert", folder)
    try:
        check_url(url)
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with build_opener().open(req, timeout=20) as resp, tmp.open("wb") as out:
            total = 0
            while chunk := resp.read(65536):
                total += len(chunk)
                if total > MAX_IMAGE_BYTES:
                    raise ValueError("image too large")
                out.write(chunk)
        kind = sniff_file(tmp)
        if not kind:
            raise ValueError("downloaded file is not JPEG/PNG/WebP/GIF")
        src = tmp
        if kind in ("png", "webp") and shutil.which("sips"):
            r = subprocess.run(
                ["sips", "-s", "format", "jpeg", str(tmp), "--out", str(conv)],
                capture_output=True,
                check=False,
            )
            if r.returncode == 0 and conv.exists() and sniff_file(conv) == "jpg":
                src, kind = conv, "jpg"
        final = place(src, folder, slug, kind)
        data["image_ref"] = final.relative_to(root).as_posix()
        Path(args.data).write_text(
            json.dumps(data, ensure_ascii=False), encoding="utf-8"
        )
        print(data["image_ref"])
        return 0
    except (ValueError, OSError, urllib.error.URLError) as e:
        print(f"Image rejected: {e}", file=sys.stderr)
        return 1
    finally:
        tmp.unlink(missing_ok=True)
        conv.unlink(missing_ok=True)


# ---------- note ----------


def site_name(url) -> str | None:
    if not isinstance(url, str):
        return None
    parts = urllib.parse.urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return None
    return parts.hostname.removeprefix("www.")


def render(data: dict, tags: list[str]) -> str:
    title = clean(data["name"]) or "Untitled Recipe"
    lines = [f"# {title}", ""]
    ref = data.get("image_ref")
    if isinstance(ref, str) and re.fullmatch(r"Files/recipes/[A-Za-z0-9._-]+", ref):
        lines += [f"![{safe_name(title)}|250]({ref})", ""]
    lines += ["## Ingredients", ""]
    for item in data.get("ingredients") or []:
        if clean(item):
            lines.append(f"- {clean(item)}")
    lines += ["", "## Instructions", ""]
    n = 0
    for step in data.get("instructions") or []:
        text = clean(step)
        if not text:
            continue
        if text.startswith("**") and text.endswith("**"):
            lines += ["", text, ""]
        else:
            n += 1
            lines.append(f"{n}. {text}")
    url = data.get("source_url")
    site = site_name(url)
    if site:
        link = urllib.parse.quote(url, safe=":/?&=%#~+,;@!$*'-._")
        lines += [
            "",
            "## Attribution",
            "",
            f"Recipe from [{site}]({link.replace(')', '%29')})",
        ]
    if tags:
        lines += ["", " ".join(f"#{t}" for t in tags)]
    return "\n".join(lines) + "\n"


def parse_tags(raw: str) -> list[str]:
    tags = [t.strip().lstrip("#") for t in raw.split(",") if t.strip()]
    for t in tags:
        if not TAG_RE.fullmatch(t):
            sys.exit(f"Invalid tag {t!r}: use letters/digits, e.g. Dessert")
    return tags[:8]


def cmd_check(args) -> int:
    data = load_data(args.data)
    path = note_path(vault_root(args.vault), data["name"])
    print(path.name)
    if path.exists():
        print("EXISTS", file=sys.stderr)
        return 3
    return 0


def cmd_write(args) -> int:
    root = vault_root(args.vault)
    data = load_data(args.data)
    path = note_path(root, data["name"])
    body = render(data, parse_tags(args.tags))
    try:
        with path.open("x", encoding="utf-8") as f:  # never overwrite
            f.write(body)
    except FileExistsError:
        print("EXISTS", file=sys.stderr)
        return 3
    print(path.relative_to(root).as_posix())
    return 0


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    for name, fn in (("check", cmd_check), ("image", cmd_image), ("write", cmd_write)):
        s = sub.add_parser(name)
        s.add_argument("--vault", required=True)
        s.add_argument("--data", required=True)
        if name == "write":
            s.add_argument("--tags", default="")
        s.set_defaults(fn=fn)
    args = p.parse_args()
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
