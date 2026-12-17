#!/usr/bin/env python3
"""Rebuild the publication lists on Publications.html from the LaTeX CV.

Usage:
    python3 tools/update_publications.py path/to/CV/content/publications_full.tex

The CV repository's workflow runs this automatically whenever the CV changes.

It reads three sections of the CV file and rewrites the matching marked blocks
in Publications.html:

    \\cvsect{Peer-Reviewed Publications}  ->  <!-- cv:journal --> ... <!-- /cv:journal -->
    \\cvsect{Submitted Manuscripts}       ->  <!-- cv:submitted --> ... <!-- /cv:submitted -->
    \\cvsect{Theses}                      ->  <!-- cv:theses --> ... <!-- /cv:theses -->

Conference proceedings ("Proceedings ..." venues) are skipped, because the
website keeps its own, longer list of proceedings by hand.

Each CV entry must look like this (one per \\item):

    Authors. Title. \\textit{Journal}, volume, pages, year. \\url{https://doi.org/...}

If an entry cannot be read, the script stops with an error and changes
nothing, so a mistake in the CV never produces a broken page.
"""

from __future__ import annotations

import html
import re
import sys
from pathlib import Path

PAGE = Path(__file__).resolve().parent.parent / "Publications.html"

MONTHS = "January February March April May June July August September October November December".split()

ACCENTS = {"'": "\u0301", '"': "\u0308", "`": "\u0300", "^": "\u0302", "~": "\u0303", "H": "\u030b", "v": "\u030c", "c": "\u0327"}


class EntryError(Exception):
    pass


# ---------------------------------------------------------------- LaTeX -> text

def latex_to_text(s: str) -> str:
    import unicodedata

    s = s.replace("\\&", "&").replace("\\%", "%").replace("\\_", "_").replace("~", " ")
    s = s.replace("---", "\u2014").replace("--", "\u2013").replace("``", "\u201c").replace("''", "\u201d")

    def accent(m):
        return unicodedata.normalize("NFC", m.group(2) + ACCENTS[m.group(1)])

    s = re.sub(r"\\([\'\"`^~Hvc])\{?([A-Za-z])\}?", accent, s)
    s = re.sub(r"\{\\([\'\"`^~Hvc])([A-Za-z])\}", accent, s)
    s = re.sub(r"\\(?:textbf|textit|emph)\{([^{}]*)\}", r"\1", s)
    s = re.sub(r"\$([^$]*)\$", r"\1", s)
    s = s.replace("{", "").replace("}", "")
    s = re.sub(r"\s+", " ", s).strip()
    if "\\" in s:
        raise EntryError(f"unsupported LaTeX command in: {s}")
    return s


# ---------------------------------------------------------------- parsing

def sections(tex: str) -> dict[str, list[str]]:
    out = {}
    for m in re.finditer(r"\\cvsect\{([^}]*)\}(.*?)(?=\\cvsect\{|\Z)", tex, re.S):
        body = m.group(2)
        env = re.search(r"\\begin\{(enumerate|itemize)\}(.*?)\\end\{\1\}", body, re.S)
        if not env:
            continue
        items = [re.sub(r"\s+", " ", i).strip() for i in re.split(r"\\item\b", env.group(2))[1:]]
        out[m.group(1).strip()] = [i for i in items if i]
    return out


INITIALS = r"(?:[A-Z][a-z]?\.(?:\s|-)?)*[A-Z][a-z]?\."
SURNAME = r"[^,{}\\.]+(?:\\.\{?[A-Za-z]\}?[^,{}\\.]*)*"
PLAIN_NAME = SURNAME + ", " + INITIALS
NAME = rf"(?:\\textbf\{{{PLAIN_NAME}\}}|{PLAIN_NAME})"
# The list ends at whitespace; a stray full stop after a bold name is allowed.
AUTHORS = re.compile(rf"^({NAME}(?:, {NAME})*)\.?\s+")


def split_authors(entry: str) -> tuple[list[str], str]:
    m = AUTHORS.match(entry)
    if not m:
        raise EntryError(f"could not read the author list in: {entry}")
    names = re.findall(NAME, m.group(1))
    return [latex_to_text(n) for n in names], entry[m.end():]


def author_line(names: list[str]) -> str:
    if len(names) == 1:
        return names[0]
    return ", ".join(names[:-1]) + ", & " + names[-1]


def find_url(text: str) -> tuple[str | None, str]:
    m = re.search(r"\\url\{([^}]*)\}", text)
    if m:
        return m.group(1), (text[:m.start()] + text[m.end():]).strip()
    m = re.search(r"DOI:\s*(10\.\S+?)\.?\s*$", text)
    if m:
        return "https://doi.org/" + m.group(1), text[:m.start()].strip()
    return None, text


def last_year(text: str) -> str:
    years = re.findall(r"\b(19\d\d|20\d\d)\b", text)
    if not years:
        raise EntryError(f"no year found in: {text}")
    return years[-1]


def parse_article(entry: str) -> dict:
    authors, rest = split_authors(entry)
    m = re.match(r"(.+?)\.\s+\\textit\{((?:[^{}]|\{[^{}]*\})*)\}\s*,?\s*(.*)$", rest)
    if not m:
        raise EntryError(f"expected 'Title. \\textit{{Venue}}, ...' in: {entry}")
    title, venue, tail = m.group(1), latex_to_text(m.group(2)), m.group(3)
    url, tail = find_url(tail)
    tail = latex_to_text(tail).rstrip(". ")
    return {"authors": authors, "title": latex_to_text(title), "venue": venue, "tail": tail, "url": url}


def journal_card(e: dict) -> str | None:
    if e["venue"].lower().startswith("proceedings"):
        return None
    tail = e["tail"]
    badge = ""
    acc = re.match(r"accepted (\w+) (\d{4})(?:, (.*))?$", tail, re.I)
    if acc:
        month, year = acc.group(1), acc.group(2)
        if month not in MONTHS:
            raise EntryError(f"unknown month '{month}' in: {tail}")
        venue = f"{e['venue']} · {acc.group(3) or 'in press'}"
        badge = (' <span class="ml-1 text-xs font-semibold bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full not-italic">'
                 f"Accepted {month[:3]} {year}</span>")
    else:
        year = last_year(tail)
        details = re.sub(rf",?\s*{year}$", "", tail).strip(", ")
        details = re.sub(r"(\d+)\s+\((\d+)\)", r"\1(\2)", details)
        venue = e["venue"] + (f", {details}" if details else "")
    return card(year, e["authors"], e["title"], html.escape(venue) + badge, e["url"])


def submitted_card(e: dict) -> str:
    m = re.match(r"submitted (\w+) (\d{4})(?:[;,]\s*(.*))?$", e["tail"], re.I)
    if not m or m.group(1) not in MONTHS:
        raise EntryError(f"expected 'submitted Month Year' after the journal in: {e['tail']}")
    extra = f" ({m.group(3)})" if m.group(3) else ""
    venue = f"Submitted to {e['venue']}, {m.group(1)} {m.group(2)}{extra}"
    return card(m.group(2), e["authors"], e["title"], html.escape(venue), e["url"])


def thesis_card(entry: str) -> str:
    authors, rest = split_authors(entry)
    m = re.match(r"(.+?)\.\s+((?:PhD|MSc|MPhil|BSc|Master's|Doctoral) thesis\b.*)$", rest)
    if not m:
        raise EntryError(f"expected 'Title. PhD/MSc thesis, ...' in: {entry}")
    url, tail = find_url(m.group(2))
    tail = latex_to_text(tail).rstrip(". ")
    parts = [p.strip() for p in re.split(r"[,;]", tail) if p.strip()]
    # Keep the degree, institution and date; drop repository housekeeping notes.
    parts = [p for p in parts if not p.lower().startswith(("institutional repository", "repository record"))]
    parts = [re.sub(r"^degree conferred", "degree awarded", p) for p in parts]
    year = re.search(r"\b(19\d\d|20\d\d)\b", tail)
    if not year:
        raise EntryError(f"no year found in: {entry}")
    return card(year.group(1), authors, latex_to_text(m.group(1)), html.escape(" · ".join(parts)), url)


# ---------------------------------------------------------------- HTML

def card(year: str, authors: list[str], title: str, venue_html: str, url: str | None) -> str:
    link = ""
    if url:
        label = "DOI" if "doi.org/" in url else "Article"
        link = (f'\n              <a href="{html.escape(url, quote=True)}" target="_blank" rel="noopener" class="pub-link">'
                f'<i class="fas fa-link" aria-hidden="true"></i> {label}</a>')
    return f"""          <li class="pub-card"><div class="flex items-start gap-3">
            <span class="pub-year">{year}</span>
            <div>
              <p class="pub-authors">{html.escape(author_line(authors))}</p>
              <p class="pub-title">{html.escape(title)}</p>
              <p class="pub-venue">{venue_html}</p>{link}
            </div>
          </div></li>"""


def replace_block(page: str, name: str, cards: list[str]) -> str:
    pattern = re.compile(rf"(<!-- cv:{name} -->).*?(\n[ \t]*<!-- /cv:{name} -->)", re.S)
    if not pattern.search(page):
        raise SystemExit(f"Publications.html: missing <!-- cv:{name} --> ... <!-- /cv:{name} --> markers")
    body = "\n" + "\n".join(cards)
    return pattern.sub(lambda m: m.group(1) + body + m.group(2), page, count=1)


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    tex = Path(sys.argv[1]).read_text(encoding="utf-8")
    secs = sections(tex)
    needed = ["Peer-Reviewed Publications", "Submitted Manuscripts", "Theses"]
    missing = [s for s in needed if s not in secs]
    if missing:
        raise SystemExit(f"CV file is missing these sections: {', '.join(missing)}")

    errors = []

    def safe(fn, item):
        try:
            return fn(item)
        except EntryError as exc:
            errors.append(str(exc))
            return None

    journal = [c for c in (safe(lambda i: journal_card(parse_article(i)), i) for i in secs[needed[0]]) if c]
    submitted = [c for c in (safe(lambda i: submitted_card(parse_article(i)), i) for i in secs[needed[1]]) if c]
    theses = [c for c in (safe(thesis_card, i) for i in secs[needed[2]]) if c]

    if errors:
        print("Could not read these CV entries; Publications.html was not changed:", file=sys.stderr)
        for e in errors:
            print("  -", e, file=sys.stderr)
        return 1

    page = PAGE.read_text(encoding="utf-8")
    new = replace_block(page, "journal", journal)
    new = replace_block(new, "submitted", submitted)
    new = replace_block(new, "theses", theses)
    if new != page:
        PAGE.write_text(new, encoding="utf-8")
        print(f"Publications.html updated: {len(journal)} articles, {len(submitted)} submitted, {len(theses)} theses.")
    else:
        print("Publications.html already matches the CV.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
