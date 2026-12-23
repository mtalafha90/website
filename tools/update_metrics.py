#!/usr/bin/env python3
"""Refresh citation counts and free-to-read links for the Publications page.

For every DOI in Publications.html this asks OpenAlex (https://openalex.org, a
free and open index) how often the work is cited and whether arXiv holds a free
copy, and writes data/publications.json. A weekly GitHub Actions workflow runs
it. If OpenAlex cannot be reached for a paper, the last known values are kept.
"""
from __future__ import annotations

import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data/publications.json"

# Free versions that OpenAlex does not list, by title as shown on the page.
FREE = {
    "Symbols and astrological terms in ancient Arabic inscriptions": "https://arxiv.org/abs/1906.02811",
    "Abundance calculations of neon isotopes in the Sun during its whole predicted life": "https://arxiv.org/abs/2602.18566",
    "PySVOrbit: A Python Package for Combined Spectroscopic and Visual Orbit Fitting for Binary Stars": "https://doi.org/10.2139/ssrn.7158730",
    "Sharjah criterion for lunar crescent visibility": "https://doi.org/10.2139/ssrn.6911299",
}


def norm(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()


def main() -> int:
    page = (ROOT / "Publications.html").read_text(encoding="utf-8")
    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    new, failed = {}, 0
    free = {norm(k): v for k, v in FREE.items()}
    for card in re.findall(r'<li class="pub-card">.*?</li>', page, re.S):
        title = html.unescape(re.sub("<.*?>", "", re.search(r'pub-title">(.*?)</p>', card, re.S)[1])).strip()
        key, entry = norm(title), {}
        doi = re.search(r'https://doi\.org/([^"]+)"', card)
        if doi:
            url = "https://api.openalex.org/works/doi:" + urllib.parse.quote(html.unescape(doi[1]))
            try:
                with urllib.request.urlopen(url, timeout=30) as r:
                    work = json.load(r)
                if work["cited_by_count"]:
                    entry["cited"] = work["cited_by_count"]
                    entry["cited_url"] = "https://openalex.org/works?filter=cites:" + work["id"].rsplit("/", 1)[-1]
                arxiv = [re.search(r"arxiv\.org/(?:abs|pdf)/([\w./-]+?)(?:v\d+)?(?:\.pdf)?$", l.get("landing_page_url") or "")
                         for l in work["locations"]]
                arxiv = [m[1] for m in arxiv if m]
                if arxiv:
                    entry["free"] = "https://arxiv.org/abs/" + arxiv[0]
            except Exception as err:  # noqa: BLE001 - keep the last known values
                failed += 1
                print(f"kept old values for {title[:50]}: {err}", file=sys.stderr)
                entry = old.get(key, {})
            time.sleep(0.2)
        if key in free:
            entry.setdefault("free", free[key])
        if entry:
            new[key] = entry
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(new, indent=1, sort_keys=True) + "\n")
    print(f"{len(new)} entries written, {failed} not refreshed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
