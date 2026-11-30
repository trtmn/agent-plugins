#!/usr/bin/env python3
"""Safely save a recipe note and its image into an Obsidian vault.

All page-controlled values (title, image URL) are handled here, never in a
shell command line.

Usage:
    save_recipe.py check --vault NAME --title TITLE
    save_recipe.py image --vault NAME --title TITLE --url IMAGE_URL
    save_recipe.py write --vault NAME --title TITLE   (markdown body on stdin)

--vault is the vault folder name under the iCloud Obsidian directory. The
RECIPE_VAULT_ROOT env var, if set, is used as the full vault path instead
(useful for tests).

Exit codes: 0 ok, 1 failed (image rejected / bad input), 3 note already exists.
"""

import argparse
import ipaddress
import os
import re
import shutil
import socket
import subprocess
import sys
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
        if not re.fullmatch(r"[^/\\\x00-\x1f]+", vault) or vault in (".", ".."):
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


# ---------- image download ----------


def check_host(host: str) -> None:
    if not host:
        raise ValueError("missing host")
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror as e:
        raise ValueError(f"cannot resolve {host}: {e}") from e
    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split("%")[0])
        if (
            not ip.is_global
            or ip.is_loopback
            or ip.is_private
            or ip.is_link_local
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_unspecified
        ):
            raise ValueError(f"refusing non-public address {ip} for {host}")


def check_url(url: str) -> None:
    parts = urllib.parse.urlsplit(url)
    if parts.scheme not in ("http", "https"):
        raise ValueError(f"refusing scheme {parts.scheme!r}")
    check_host(parts.hostname or "")


class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_url(urllib.parse.urljoin(req.full_url, newurl))
        return super().redirect_request(req, fp, code, msg, headers, newurl)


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


def cmd_image(args) -> int:
    root = vault_root(args.vault)
    folder = root / "Files" / "recipes"
    folder.mkdir(parents=True, exist_ok=True)
    slug = slugify(safe_name(args.title))
    tmp = contained(folder / f".{slug}.download", folder)
    try:
        check_url(args.url)
        opener = urllib.request.build_opener(SafeRedirect)
        req = urllib.request.Request(args.url, headers={"User-Agent": UA})
        with opener.open(req, timeout=20) as resp, tmp.open("wb") as out:
            total = 0
            while chunk := resp.read(65536):
                total += len(chunk)
                if total > MAX_IMAGE_BYTES:
                    raise ValueError("image too large")
                out.write(chunk)
        with tmp.open("rb") as f:
            kind = sniff(f.read(16))
        if not kind:
            raise ValueError("downloaded file is not JPEG/PNG/WebP/GIF")
        final = contained(folder / f"{slug}.{kind}", folder)
        tmp.replace(final)
        if kind in ("png", "webp") and shutil.which("sips"):
            jpg = contained(folder / f"{slug}.jpg", folder)
            r = subprocess.run(
                ["sips", "-s", "format", "jpeg", str(final), "--out", str(jpg)],
                capture_output=True,
                check=False,
            )
            if r.returncode == 0 and jpg.exists():
                final.unlink()
                final = jpg
        print(final.relative_to(root).as_posix())
        return 0
    except (ValueError, OSError, urllib.error.URLError) as e:
        print(f"Image rejected: {e}", file=sys.stderr)
        return 1
    finally:
        tmp.unlink(missing_ok=True)


def cmd_check(args) -> int:
    path = note_path(vault_root(args.vault), args.title)
    print(path.name)
    if path.exists():
        print("EXISTS", file=sys.stderr)
        return 3
    return 0


def cmd_write(args) -> int:
    root = vault_root(args.vault)
    path = note_path(root, args.title)
    body = sys.stdin.read()
    if not body.strip():
        print("Empty body on stdin", file=sys.stderr)
        return 1
    try:
        with path.open("x", encoding="utf-8") as f:  # never overwrite
            f.write(body if body.endswith("\n") else body + "\n")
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
        s.add_argument("--title", required=True)
        if name == "image":
            s.add_argument("--url", required=True)
        s.set_defaults(fn=fn)
    args = p.parse_args()
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
