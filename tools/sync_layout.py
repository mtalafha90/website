#!/usr/bin/env python3
"""Keep the shared parts of every page identical.

Each page holds three marked blocks:

    <!-- layout:head -->   ...   <!-- /layout:head -->
    <!-- layout:header --> ...   <!-- /layout:header -->
    <!-- layout:footer --> ...   <!-- /layout:footer -->

This script rewrites whatever is between the markers. Everything else on the
page (its <title>, its <meta name="description"> and its main content) is
left alone. The link-preview tags are built from the page's own title and
description, so those two lines are the only head content you edit by hand.

To change the menu, the footer or the social links, edit this file and run:

    python3 tools/sync_layout.py        (or: npm run sync)

Then rebuild the stylesheet (npm run build:css) in case new classes were used.
`--check` exits with an error if any page is out of date, without writing.
"""

from __future__ import annotations

import datetime
import html
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent

# Public address of the site. If you move to a custom domain, change this
# one line and run the script again (see README.md).
SITE_URL = "https://mtalafha90.github.io/website/"

SITE_NAME = "Dr Mohammed H. Talafha"
SHARE_IMAGE = "images/share.jpg"  # 1200 x 630 link-preview picture

# Menu: (file, label). The order here is the order on screen.
NAV = [
    ("About.html", "About"),
    ("Research.html", "Research"),
    ("Labs.html", "Labs"),
    ("Publications.html", "Publications"),
    ("Projects.html", "Projects"),
    ("Supervision.html", "Teaching"),
    ("Activities.html", "Activities"),
    ("Notes.html", "Notes"),
    ("Grants.html", "Grants"),
    ("Contact.html", "Contact"),
]

# Pages that get the shared layout. 404.html uses absolute links because
# GitHub Pages serves it from whatever address was mistyped.
# Pages that are not in the menu: (file, menu entry to highlight).
SUBPAGES = {
    "Lab.html": "Labs.html",
    "Crescent.html": "Labs.html",
    "Orbits.html": "Labs.html",
    "Nuclear.html": "Labs.html",
    "Dynamo.html": "Labs.html",
    "Cycles.html": "Labs.html",
    "Disc.html": "Labs.html",
    "Cnn.html": "Labs.html",
    "Pinn.html": "Labs.html",
    "Talks.html": "Activities.html",
    "notes/sharjah-criterion.html": "Notes.html",
    "notes/pysvorbit.html": "Notes.html",
    "notes/polar-field-ceiling.html": "Notes.html",
}

# Arabic pages: (file, label). Each has an English page of the same name.
NAV_AR = [
    ("ar/About.html", "نبذة عني"),
    ("ar/Research.html", "الأبحاث"),
    ("ar/Contact.html", "تواصل معي"),
]
ARABIC = {f for f, _ in NAV_AR}

PAGES = ["index.html"] + [f for f, _ in NAV] + list(SUBPAGES) + [f for f, _ in NAV_AR] + ["404.html"]
ABSOLUTE_LINK_PAGES = {"404.html"}
NOT_IN_SITEMAP = {"404.html"}

SOCIAL = [
    ("Google Scholar", "https://scholar.google.com/citations?user=68b4W24AAAAJ", "fa-brands fa-google-scholar"),
    ("ORCID", "https://orcid.org/0000-0003-4671-1759", "fa-brands fa-orcid"),
    ("GitHub", "https://github.com/mtalafha90", "fa-brands fa-github"),
    ("LinkedIn", "https://www.linkedin.com/in/mohammed-talafha-356ba5104/", "fa-brands fa-linkedin"),
    ("YouTube", "https://www.youtube.com/@mohammedtalafha7495", "fa-brands fa-youtube"),
    ("X (Twitter)", "https://www.twitter.com/MohammedTalafh1", "fa-brands fa-x-twitter"),
    ("Facebook", "https://www.facebook.com/MTALAFHA90", "fa-brands fa-facebook"),
]

# Visitor statistics (optional). Create a free site at https://www.goatcounter.com
# and put its code here: for https://talafha.goatcounter.com write "talafha".
# GoatCounter uses no cookies. Leave empty for no statistics.
GOATCOUNTER = ""

# Runs before the page is drawn, so a visitor who chose a theme never sees
# a flash of the other one.
THEME_SCRIPT = (
    "<script>try{var t=localStorage.getItem('theme');"
    "if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t)}catch(e){}"
    # ?embed=1 hides the menu and footer, for labs shown inside another site.
    "if(/[?&]embed=1/.test(location.search))document.documentElement.classList.add('embed')</script>"
)


def page_url(name: str) -> str:
    return SITE_URL if name == "index.html" else SITE_URL + name


def prefix_for(page: str) -> str:
    """Prefix for links to other files of the site."""
    if page in ABSOLUTE_LINK_PAGES:
        return urlparse(SITE_URL).path
    return "../" * page.count("/")


def translation(page: str) -> str | None:
    """The same page in the other language, if there is one."""
    if page in ARABIC:
        return page[len("ar/"):]
    return f"ar/{page}" if f"ar/{page}" in ARABIC else None


def read_meta(text: str, page: str) -> tuple[str, str]:
    title = re.search(r"<title>(.*?)</title>", text, re.S)
    desc = re.search(r'<meta name="description" content="(.*?)"\s*/?>', text, re.S)
    if not title or not desc:
        sys.exit(f"{page}: needs a <title> and a <meta name=\"description\"> outside the layout block")
    return html.unescape(title.group(1).strip()), html.unescape(desc.group(1).strip())


def head_block(page: str, title: str, desc: str) -> str:
    p = prefix_for(page)
    e = lambda s: html.escape(s, quote=True)  # noqa: E731
    lines = [
        f'<link rel="stylesheet" href="{p}css/site.css">',
        f'<link rel="stylesheet" href="{p}css/icons.css">',
        f'<link rel="icon" href="{p}favicon.svg" type="image/svg+xml">',
        f'<link rel="icon" href="{p}favicon.ico" sizes="32x32">',
        f'<link rel="apple-touch-icon" href="{p}images/apple-touch-icon.png">',
        '<meta name="theme-color" content="#4338ca">',
        THEME_SCRIPT,
        f'<script src="{p}js/site.js" defer></script>',
    ]
    if page not in NOT_IN_SITEMAP:
        lines.append(f'<link rel="canonical" href="{page_url(page)}">')
    else:
        lines.append('<meta name="robots" content="noindex">')
    other = translation(page)
    if other:
        en, ar = (other, page) if page in ARABIC else (page, other)
        lines.append(f'<link rel="alternate" hreflang="en" href="{page_url(en)}">')
        lines.append(f'<link rel="alternate" hreflang="ar" href="{page_url(ar)}">')
    if GOATCOUNTER:
        lines.append(f'<script data-goatcounter="https://{GOATCOUNTER}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>')
    lines += [
        f'<meta property="og:type" content="{"article" if page.startswith("notes/") else "website"}">',
        f'<meta property="og:locale" content="{"ar_AE" if page in ARABIC else "en_GB"}">',
        f'<meta property="og:site_name" content="{e(SITE_NAME)}">',
        f'<meta property="og:title" content="{e(title)}">',
        f'<meta property="og:description" content="{e(desc)}">',
        f'<meta property="og:url" content="{page_url(page)}">',
        f'<meta property="og:image" content="{SITE_URL}{SHARE_IMAGE}">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        f'<meta property="og:image:alt" content="{e(SITE_NAME)}, computational astrophysicist">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="twitter:site" content="@MohammedTalafh1">',
        f'<meta name="twitter:title" content="{e(title)}">',
        f'<meta name="twitter:description" content="{e(desc)}">',
        f'<meta name="twitter:image" content="{SITE_URL}{SHARE_IMAGE}">',
    ]
    return "\n".join("  " + l for l in lines)


def nav_links(page: str, cls: str) -> str:
    p = prefix_for(page)
    out = []
    for href, label in NAV_AR if page in ARABIC else NAV:
        current = ' aria-current="page"' if href == page else ' aria-current="true"' if href == SUBPAGES.get(page) else ""
        out.append(f'<a href="{p}{href}" class="{cls}"{current}>{label}</a>')
    return "\n".join(out)


def header_block(page: str) -> str:
    p = prefix_for(page)
    ar = page in ARABIC
    home = p + ("ar/About.html" if ar else "index.html")
    # Words of the header and footer in both languages.
    skip, name, menu, menu_mob, dark, theme, short = (
        ("انتقل إلى المحتوى الرئيسي", "محمد طلافحة", "القائمة الرئيسية", "القائمة الرئيسية (للهاتف)",
         "التبديل إلى المظهر الداكن", "تغيير المظهر", "القائمة") if ar else
        ("Skip to main content", "Mohammed H. Talafha", "Main menu", "Main menu (mobile)",
         "Switch to dark theme", "Switch colour theme", "Menu"))
    other = p + (translation(page) or "ar/About.html")
    lang = (f'<a href="{other}" class="icon-btn text-sm font-semibold" lang="en" hreflang="en" aria-label="English version" title="English">EN</a>' if ar else
            f'<a href="{other}" class="icon-btn text-sm font-semibold" lang="ar" hreflang="ar" aria-label="النسخة العربية" title="العربية">ع</a>')
    desktop = nav_links(page, "nav-link")
    mobile = nav_links(page, "nav-link block")
    indent = lambda s, n: "\n".join(" " * n + l for l in s.splitlines())  # noqa: E731
    return f"""  <a href="#main" class="skip-link">{skip}</a>
  <header class="sticky top-0 z-40 bg-white/90 backdrop-blur border-b border-gray-200">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
      <a href="{home}" class="flex items-center gap-2 font-bold text-gray-900 hover:text-indigo-700 min-w-0">
        <span class="w-9 h-9 rounded-lg bg-indigo-700 text-white flex items-center justify-center text-sm tracking-tight flex-shrink-0" aria-hidden="true">MT</span>
        <span class="truncate lg:hidden xl:inline">{name}</span>
      </a>
      <nav aria-label="{menu}" class="hidden lg:flex items-center gap-1">
{indent(desktop, 8)}
      </nav>
      <div class="flex items-center gap-1 flex-shrink-0">
        {lang}
        <button type="button" class="icon-btn" data-theme-toggle aria-label="{dark}" title="{theme}">
          <i class="fas fa-moon" aria-hidden="true"></i>
        </button>
        <details class="mobile-menu lg:hidden relative">
          <summary class="icon-btn cursor-pointer"><i class="fas fa-bars" aria-hidden="true"></i><span class="sr-only">{short}</span></summary>
          <nav aria-label="{menu_mob}" class="absolute end-0 mt-2 w-56 bg-white border border-gray-200 rounded-xl shadow-xl p-2 flex flex-col">
{indent(mobile, 12)}
          </nav>
        </details>
      </div>
    </div>
  </header>"""


def footer_block(page: str) -> str:
    p = prefix_for(page)
    ar = page in ARABIC
    year = datetime.date.today().year
    name, cv, profiles = (("محمد طلافحة", "تحميل السيرة الذاتية (PDF، بالإنجليزية)", "حساباتي على مواقع أخرى") if ar else
                          ("Mohammed H. Talafha", "Download CV (PDF)", "Profiles elsewhere"))
    icons = "\n".join(
        f'          <li><a href="{url}" target="_blank" rel="noopener" class="icon-btn" aria-label="{label}" title="{label}">'
        f'<i class="{icon}" aria-hidden="true"></i></a></li>'
        for label, url, icon in SOCIAL
    )
    return f"""  <footer class="border-t border-gray-200 bg-white/90">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col md:flex-row items-center justify-between gap-4 text-sm text-gray-600">
      <p class="text-center md:text-start">&copy; {year} {name} ·
        <a href="{p}files/Mohammed_Talafha_CV.pdf" download="Mohammed_Talafha_CV.pdf" class="font-semibold text-indigo-700 hover:underline"><i class="fas fa-file-arrow-down" aria-hidden="true"></i> {cv}</a>
      </p>
      <nav aria-label="{profiles}">
        <ul class="flex flex-wrap justify-center gap-1">
{icons}
        </ul>
      </nav>
    </div>
  </footer>"""


def replace_block(text: str, name: str, body: str, page: str) -> str:
    pattern = re.compile(rf"(<!-- layout:{name} -->).*?(\n[ \t]*<!-- /layout:{name} -->)", re.S)
    if not pattern.search(text):
        sys.exit(f"{page}: missing the <!-- layout:{name} --> ... <!-- /layout:{name} --> markers")
    return pattern.sub(lambda m: m.group(1) + "\n" + body + m.group(2), text, count=1)


def sitemap() -> str:
    today = datetime.date.today().isoformat()
    urls = "\n".join(
        f"  <url><loc>{page_url(p)}</loc><lastmod>{today}</lastmod></url>"
        for p in PAGES if p not in NOT_IN_SITEMAP
    )
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            f"{urls}\n</urlset>\n")


def robots() -> str:
    return f"User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}sitemap.xml\n"


def main() -> int:
    check = "--check" in sys.argv
    stale = []
    for page in PAGES:
        path = ROOT / page
        old = path.read_text(encoding="utf-8")
        title, desc = read_meta(old, page)
        new = replace_block(old, "head", head_block(page, title, desc), page)
        new = replace_block(new, "header", header_block(page), page)
        new = replace_block(new, "footer", footer_block(page), page)
        if new != old:
            stale.append(page)
            if not check:
                path.write_text(new, encoding="utf-8")

    # The sitemap's dates change daily, so only the list of pages is checked.
    sm_path = ROOT / "sitemap.xml"
    strip_dates = lambda s: re.sub(r"<lastmod>.*?</lastmod>", "", s)  # noqa: E731
    if not sm_path.exists() or strip_dates(sm_path.read_text()) != strip_dates(sitemap()):
        stale.append("sitemap.xml")
        if not check:
            sm_path.write_text(sitemap())
    rb_path = ROOT / "robots.txt"
    if not rb_path.exists() or rb_path.read_text() != robots():
        stale.append("robots.txt")
        if not check:
            rb_path.write_text(robots())

    if check and stale:
        print("Out of date (run: python3 tools/sync_layout.py):", ", ".join(stale))
        return 1
    print(("Up to date." if not stale else "Updated: " + ", ".join(stale)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
