#!/usr/bin/env python3
"""
Build KinGuard's on-device web-category pack (KGCB v1 Bloom filters) from the UT1 blacklists.

Source data: "Blacklists UT1" by Fabrice Prigent, Université Toulouse Capitole,
https://dsi.ut-capitole.fr/blacklists/ , licensed CC BY-SA 4.0
(https://creativecommons.org/licenses/by-sa/4.0/). Attribution is required; the generated asset
is a derivative and is distributed under the same licence (see README "Website categories").

Usage:
  python3 tools/build_categories.py --out app/src/main/assets/categories.kgcb
  python3 tools/build_categories.py --source mirror --out ...   # GitHub mirror (olbat/ut1-blacklists)
  python3 tools/build_categories.py --from-dir DIR --out ...     # offline: DIR/<ut1cat>/domains

The Bloom hashing MUST match core/src/main/kotlin/com/kinguard/core/web/BloomCategories.kt.
Only the Python standard library is used.
"""
import argparse
import io
import math
import os
import re
import struct
import sys
import tarfile
import urllib.error
import urllib.request

# Contract category -> UT1 categories (UT1 has no direct "weapons" list).
MAPPING = {
    "adult": ["adult"],
    "gambling": ["gambling"],
    "drugs": ["drogue"],
    "dating": ["dating"],
    "proxy_vpn": ["vpn", "redirector"],
    "malware": ["malware", "phishing", "cryptojacking"],
    "social_media": ["social_networks"],
    "gaming": ["games"],
    "streaming": ["audio-video"],
    "chat": ["chat"],
    "violence": ["agressif"],
}

UT1_TARBALL = "https://dsi.ut-capitole.fr/blacklists/download/{cat}.tar.gz"
MIRROR_RAW = "https://raw.githubusercontent.com/olbat/ut1-blacklists/master/blacklists/{cat}/domains"

LABEL = re.compile(r"^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?$")
MASK = (1 << 64) - 1
PRIME = 0x100000001B3
OFFSET1 = 0xCBF29CE484222325
OFFSET2 = 0x84222325CBF29CE4


def normalize(raw):
    """Same rules as core Domains.normalize (subset relevant to list entries)."""
    s = raw.strip().lower().lstrip(".")
    s = s.split("/")[0].split(":")[0].rstrip(".")
    if not s or len(s) > 253 or s.startswith("#"):
        return None
    labels = s.split(".")
    if len(labels) < 2 or any(not LABEL.match(l) for l in labels):
        return None
    if all(l.isdigit() for l in labels):  # IPv4 literal
        return None
    return s


def fnv1a64(data, offset):
    h = offset
    for b in data:
        h ^= b
        h = (h * PRIME) & MASK
    return h


def bloom(domains, fpr):
    n = max(len(domains), 1)
    m = max(64, math.ceil(-n * math.log(fpr) / (math.log(2) ** 2)))
    k = min(32, max(1, round(m / n * math.log(2))))
    bits = bytearray((m + 7) // 8)
    for d in domains:
        key = d.encode("utf-8")
        h1 = fnv1a64(key, OFFSET1)
        h2 = fnv1a64(key, OFFSET2) | 1
        for i in range(k):
            bit = ((h1 + i * h2) & MASK) % m
            bits[bit >> 3] |= 1 << (bit & 7)
    return k, m, bytes(bits)


def write_pack(path, filters):
    with open(path, "wb") as f:
        f.write(b"KGCB")
        f.write(struct.pack(">BH", 1, len(filters)))
        for name, (k, m, n, bits) in filters.items():
            nb = name.encode("utf-8")
            f.write(struct.pack(">B", len(nb)))
            f.write(nb)
            f.write(struct.pack(">BqII", k, m, n, len(bits)))
            f.write(bits)


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "kinguard-category-builder"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()


def load_ut1(cat, source, from_dir):
    if from_dir:
        p = os.path.join(from_dir, cat, "domains")
        if not os.path.exists(p):
            return None
        with open(p, encoding="utf-8", errors="ignore") as f:
            return f.read().splitlines()
    try:
        if source == "ut1":
            data = fetch(UT1_TARBALL.format(cat=cat))
            with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
                for member in tar.getmembers():
                    if member.name.endswith("/domains") and member.isfile():
                        return tar.extractfile(member).read().decode("utf-8", "ignore").splitlines()
            return None
        try:
            return fetch(MIRROR_RAW.format(cat=cat)).decode("utf-8", "ignore").splitlines()
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
        # Large lists (adult) are split in the mirror: domains.0, domains.1, ...
        lines, part = [], 0
        while True:
            try:
                lines += fetch(MIRROR_RAW.format(cat=cat) + f".{part}").decode("utf-8", "ignore").splitlines()
            except urllib.error.HTTPError as e:
                if e.code == 404 and part > 0:
                    return lines
                raise
            part += 1
    except Exception as e:  # network blocked, 404
        print(f"  ! {cat}: {e}", file=sys.stderr)
        return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True)
    ap.add_argument("--source", choices=["ut1", "mirror"], default="ut1")
    ap.add_argument("--from-dir")
    ap.add_argument("--fpr", type=float, default=0.001, help="Bloom false-positive rate per probe")
    ap.add_argument("--only", help="comma-separated contract categories to include")
    args = ap.parse_args()

    wanted = set(args.only.split(",")) if args.only else set(MAPPING)
    filters, missing = {}, []
    for contract_cat, ut1_cats in MAPPING.items():
        if contract_cat not in wanted:
            continue
        domains = set()
        for c in ut1_cats:
            lines = load_ut1(c, args.source, args.from_dir)
            if lines is None:
                missing.append(c)
                continue
            domains.update(d for d in map(normalize, lines) if d)
        if not domains:
            continue
        k, m, bits = bloom(sorted(domains), args.fpr)
        filters[contract_cat] = (k, m, len(domains), bits)
        print(f"  {contract_cat:13s} {len(domains):>9,d} domains  k={k}  {len(bits)/1024:,.0f} KiB")

    if not filters:
        print("no category data could be loaded", file=sys.stderr)
        return 1
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    write_pack(args.out, filters)
    print(f"wrote {args.out} ({os.path.getsize(args.out)/1024:,.0f} KiB), categories: {', '.join(filters)}")
    if missing:
        print(f"WARNING: missing UT1 lists: {', '.join(missing)}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
