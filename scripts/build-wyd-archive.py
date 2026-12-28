"""Build the private preview archive offline. Never write the payload into the repo.
Usage: python scripts/build-wyd-archive.py WYD_PLUGIN_ROOT TASKS_DIR PRIVATE_OUTPUT.json
Requires openpyxl and the installed WYD global-importer-prospecting adapter.
"""
import json
import re
import sys
import zipfile
from pathlib import Path
from urllib.parse import urlsplit

import openpyxl

sys.dont_write_bytecode = True
MARKETS = {"秘鲁": ("PE", 11), "智利": ("CL", 8), "厄瓜多尔": ("EC", 13), "哥伦比亚": ("CO", 9)}
ANDES = "gel-polish-andes-20261116"
REPORTS = [
    (ANDES, "gel-polish-customs-prospects-10.xlsx"),
    (ANDES, "gel-polish-customs-prospects-batch2-10.xlsx"),
    ("nail-pe-cl-new-20261205", "nail-china-importers-peru-chile-10.xlsx"),
]


def link(value):
    match = re.match(r'^=HYPERLINK\("([^"]+)"', value or "", re.I)
    url = match[1] if match else value or ""
    parsed = urlsplit(url)
    if parsed.scheme in ("https", "http") and parsed.hostname and not parsed.username:
        return url
    return ""


def entity(country, number):
    iso, length = MARKETS[country]
    if not re.fullmatch(r"\d{%d}" % length, number):
        raise ValueError("Unrecognized company identifier")
    return iso + ":" + number


def reports(tasks, companies):
    for folder, file in REPORTS:
        book = openpyxl.load_workbook(tasks / folder / file, read_only=True)
        try:
            rows = list(book["Customers"].values)[4:14]
            if len(rows) != 10:
                raise ValueError(file)
            for index, row in enumerate(rows, 5):
                country, _, city = row[4].partition(" / ")
                tax = re.search(r"(RUC|NIT|RUT)\s*([0-9.]+)(?:-[0-9Kk])?", row[5] + " " + row[6])
                key = entity(country, tax[2].replace(".", ""))
                company = companies.setdefault(key, dict(id=key, country=country, history=[], lines=[]))
                company["history"].append(dict(file=file, row=index, name=row[3], source=link(row[13]),
                                               note=row[10], risk=row[12], product=row[8], grade=row[1], score=int(row[2])))
                company.update(name=row[3], city=city or company.get("city",""), role=row[5].split("；")[0],
                               tax=tax[0], website=link(row[7]) or company.get("website",""),
                               product=row[8], grade=row[1], score=int(row[2]), angle=row[11])
        finally:
            book.close()


def weekly(tasks, companies):
    from common import registry, file_meta
    from adapters.peru import iter_evidence
    base = tasks / ANDES
    cfg = registry()["PE"]
    sources = {}
    for f in sorted(base.glob("pe-run-*/run.json")):
        run = json.loads(f.read_text())
        item = run["evidence"][0]
        url = item["source_url"]
        sources[url] = (item["file_sha256"], run["sources"][0]["query"])
    expected = {"ma"+s+"26.zip" for s in ("280410","051110","121810","192510","260111","020811")}
    if {Path(url).name for url in sources} != expected or len(sources) != 6:
        raise ValueError("Unexpected week manifest")
    seen = {}
    for url, (digest, query) in sorted(sources.items()):
        file = base / "cache" / ("pe-" + Path(url).name)
        meta = file_meta(file, url, cfg)
        if meta["sha256"] != digest or zipfile.ZipFile(file).testzip():
            raise ValueError(file)
        query.update({"from": "2026-09-28", "to": "2026-11-08"})
        for raw in iter_evidence(file, cfg, query, meta):
            if not raw["identifier"].startswith("4:20"):
                continue
            if str(raw["hs"]) != "3304300000" or not "2026-09-28" <= raw["date"] <= "2026-11-08":
                raise ValueError("Unexpected customs coverage")
            number = raw["identifier"][2:]
            key = entity("秘鲁", number)
            record = raw["record_key"]
            if record in seen:
                if seen[record] != (key, raw["description"]):
                    raise ValueError("Conflicting declaration lines")
                continue
            seen[record] = (key, raw["description"])
            company = companies.setdefault(key, dict(id=key, country="秘鲁", tax="RUC "+number,
                name=raw["name_raw"], city="", role="进口商", history=[], lines=[], grade="", score=None,
                website="", product="", angle=""))
            company.update(declared=raw["name_raw"], truncated=raw["name_may_be_truncated"])
            company["lines"].append(dict(date=raw["date"], key=record, origin=raw["country_origin"] or "",
                description=raw["description"], file=Path(url).name, row=raw["source_record"]))
        print(file.name, "verified", flush=True)


def build(plugin, tasks, output):
    if output.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Output must be private and outside the project")
    sys.path.insert(0, str(plugin / "skills/global-importer-prospecting/scripts"))
    companies = {}
    reports(tasks, companies)
    weekly(tasks, companies)
    for c in companies.values():
        c["lines"].sort(key=lambda r: (r["date"],r["key"]), reverse=True)
    payload = json.dumps(list(companies.values()), ensure_ascii=False, separators=(",", ":"))
    with output.open("x", encoding="utf-8") as f:
        f.write(payload)
    print(len(companies), "companies", len(payload.encode()), "bytes")


if __name__ == "__main__":
    import os
    os.umask(0o077)
    build(*map(Path, sys.argv[1:]))
