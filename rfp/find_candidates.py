"""Lists open CanadaBuys notices that may suit Zerrow, for the weekly RFP scan to review.

Two sources:
1. The CanadaBuys open-data file of open tenders (federal and MERX notices, with full
   descriptions). Filtered by WORK words.
2. One CanadaBuys keyword search, open notices only, newest first. This catches the BC Bid,
   municipal and other provincial copies that the open-data file leaves out. CanadaBuys blocks
   fast or cloud visitors with 403 for a few minutes, so the search retries with long pauses.

Matching is deliberately loose: the scan judges fit, this only cuts thousands of notices to a
list worth reading.

Usage: python3 rfp/find_candidates.py [--min-days N] [--since-days N] [--csv PATH]
"""
import argparse
import csv
import datetime
import html
import io
import re
import time
import urllib.error
import urllib.request

OPEN_CSV = "https://canadabuys.canada.ca/opendata/pub/openTenderNotice-ouvertAvisAppelOffres.csv"
NOTICE_URL = "https://canadabuys.canada.ca/en/tender-opportunities/tender-notice/"

# Space-separated words are OR'ed by CanadaBuys; quoted phrases return nothing.
SEARCH_WORDS = "website marketing advertising branding campaign video usability Drupal WordPress membership artificial"
SEARCH_URL = ("https://canadabuys.canada.ca/en/tender-opportunities?words=" + SEARCH_WORDS.replace(" ", "+")
              + "&status%5B87%5D=87&items_per_page=200&order=pub_ifnot_amended&sort=desc")
# The notice list is the second of four pagers on the page, hence page=,N,0,0.
MAX_SEARCH_PAGES = 2

WORK = re.compile(
    r"web ?site|web design|web development|drupal|wordpress|user experience|\bux\b|usability|"
    r"service design|digital strateg|digital marketing|digital experience|marketing|advertis|"
    r"campaign|branding|brand (identity|strategy|refresh)|creative services|graphic design|"
    r"video production|videograph|photograph|social media|communications? (strategy|services|plan)|"
    r"content strategy|artificial intelligence|\bai\b|chatbot|membership|association management|"
    r"engagement platform|accessibility|wcag|"
    r"site web|site internet|conception graphique|publicit|image de marque|exp[eé]rience utilisateur|"
    r"intelligence artificielle|vid[eé]o",
    re.IGNORECASE,
)

# Loose words like "campaign" and "video" also hit equipment and construction buys.
NOT_OUR_WORK = re.compile(
    r"construction|renovation|roof|hvac|paving|vehicle|furniture|janitorial|snow|"
    r"surveillance camera|cctv|security guard|uniform|fuel|aircraft|vessel|ammunition",
    re.IGNORECASE,
)


def fetch(url, tries=1, wait=120):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return resp.read().decode("utf-8-sig")
        except urllib.error.HTTPError as e:
            if e.code != 403 or attempt == tries - 1:
                raise
            time.sleep(wait)


def field(row, prefix):
    return next((v for k, v in row.items() if k.startswith(prefix)), "") or ""


def open_data_hits(text, cutoff):
    hits = []
    for row in csv.DictReader(io.StringIO(text)):
        closing = field(row, "tenderClosingDate")[:10]
        if not closing or closing < cutoff:
            continue
        title = field(row, "title-titre-eng") or field(row, "title-titre-fra")
        about = " ".join([title, field(row, "tenderDescription-descriptionAppelOffres-eng")[:1500],
                          field(row, "unspscDescription-eng"), field(row, "gsinDescription-nibsDescription-eng")])
        if not WORK.search(about) or NOT_OUR_WORK.search(title):
            continue
        url = field(row, "noticeURL-URLavis-eng") or NOTICE_URL + field(row, "referenceNumber")
        org = f"{field(row, 'contractingEntityName-nomEntitContractante-eng')} ({field(row, 'contractingEntityAddressProvince').strip()})"
        hits.append((closing, title, org, field(row, "solicitationNumber"), url))
    return hits


def cell(row_html, name):
    m = re.search(r'<td headers="view-' + name + r'[^"]*"[^>]*>(.*?)</td>', row_html, re.S)
    return html.unescape(re.sub(r"<[^>]+>", " ", m.group(1))).split() if m else []


def search_hits(page, cutoff, since):
    hits, oldest = [], None
    for row in re.findall(r"<tr>(.*?)</tr>", page, re.S):
        link = re.search(r'<a (?:title="([^"]*)" )?href="/en/tender-opportunities/tender-notice/([^"]+)">([^<]*)</a>', row)
        if not link:
            continue
        title = html.unescape(link.group(1) or link.group(3)).strip()
        published = "".join(cell(row, "pub-ifnot-amended")[:1]).replace("/", "-")
        oldest = min(oldest or published, published)
        closing = "".join(cell(row, "field-tender-closing-date")[:1]).replace("/", "-")
        if published < since or (closing and closing < cutoff) or not WORK.search(title) or NOT_OUR_WORK.search(title):
            continue
        hits.append((closing or "no date", title, " ".join(cell(row, "field-tender-organization")),
                     "", NOTICE_URL + link.group(2)))
    return hits, oldest


def show(label, hits):
    print(f"\n{label}: {len(hits)}")
    for closing, title, org, sol, url in sorted(hits):
        print(f"- {closing} | {title} | {org} | {sol} | {url}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--min-days", type=int, default=5, help="skip notices closing sooner than this")
    ap.add_argument("--since-days", type=int, default=8, help="search: only notices published or amended this recently")
    ap.add_argument("--csv", help="read a downloaded open-data file instead of fetching")
    args = ap.parse_args()

    today = datetime.date.today()
    cutoff = (today + datetime.timedelta(days=args.min_days)).isoformat()
    since = (today - datetime.timedelta(days=args.since_days)).isoformat()
    print(f"Closing on or after {cutoff}. Search keeps notices published or amended since {since}.")

    csv_text = open(args.csv, encoding="utf-8-sig").read() if args.csv else fetch(OPEN_CSV)
    from_csv = open_data_hits(csv_text, cutoff)
    show("Open data (federal and MERX)", from_csv)

    found, oldest = [], None
    for page_no in range(MAX_SEARCH_PAGES):
        try:
            page = fetch(f"{SEARCH_URL}&page=%2C{page_no}%2C0%2C0", tries=6)
        except urllib.error.HTTPError as e:
            print(f"\nKeyword search page {page_no + 1} failed after retries (HTTP {e.code}): {SEARCH_URL}")
            break
        hits, oldest = search_hits(page, cutoff, since)
        found += hits
        if not oldest or oldest < since:
            break
        time.sleep(20)
    seen = {h[4] for h in from_csv}
    show("Keyword search (BC Bid, municipal, other provinces; not in open data)", [h for h in found if h[4] not in seen])
    if oldest and oldest > since:
        print(f"\nWarning: the search only reached back to {oldest}; notices from {since} to then were not seen.")


if __name__ == "__main__":
    main()
