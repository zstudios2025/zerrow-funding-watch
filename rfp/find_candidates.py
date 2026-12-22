"""Lists open CanadaBuys notices that may suit Zerrow, for the weekly RFP scan to review.

Reads the CanadaBuys open-data file of open tenders (federal and MERX notices; BC Bid
copies are not in it, so the scan also searches CanadaBuys by keyword). Matching is
deliberately loose: the scan judges fit, this only cuts about 1,000 notices to a few dozen.

Usage: python3 rfp/find_candidates.py [--min-days N] [--csv PATH]
"""
import argparse
import csv
import datetime
import io
import re
import urllib.request

OPEN_CSV = "https://canadabuys.canada.ca/opendata/pub/openTenderNotice-ouvertAvisAppelOffres.csv"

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


def load_rows(path):
    if path:
        with open(path, encoding="utf-8-sig") as f:
            return list(csv.DictReader(f))
    with urllib.request.urlopen(OPEN_CSV, timeout=120) as resp:
        text = resp.read().decode("utf-8-sig")
    return list(csv.DictReader(io.StringIO(text)))


def field(row, prefix):
    return next((v for k, v in row.items() if k.startswith(prefix)), "") or ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--min-days", type=int, default=5, help="skip notices closing sooner than this")
    ap.add_argument("--csv", help="read a downloaded copy instead of fetching")
    args = ap.parse_args()

    cutoff = datetime.date.today() + datetime.timedelta(days=args.min_days)
    hits = []
    for row in load_rows(args.csv):
        closing = field(row, "tenderClosingDate")[:10]
        if not closing or closing < cutoff.isoformat():
            continue
        title = field(row, "title-titre-eng") or field(row, "title-titre-fra")
        text = " ".join([title, field(row, "tenderDescription-descriptionAppelOffres-eng")[:1500],
                         field(row, "unspscDescription-eng"), field(row, "gsinDescription-nibsDescription-eng")])
        if not WORK.search(text) or NOT_OUR_WORK.search(title):
            continue
        ref = field(row, "referenceNumber")
        url = field(row, "noticeURL-URLavis-eng") or f"https://canadabuys.canada.ca/en/tender-opportunities/tender-notice/{ref}"
        hits.append((closing, title, field(row, "contractingEntityName-nomEntitContractante-eng"),
                     field(row, "contractingEntityAddressProvince"), field(row, "solicitationNumber"), url))

    hits.sort()
    print(f"{len(hits)} candidates closing on or after {cutoff.isoformat()}")
    for closing, title, entity, prov, sol, url in hits:
        print(f"- {closing} | {title} | {entity} ({prov.strip()}) | {sol} | {url}")


if __name__ == "__main__":
    main()
