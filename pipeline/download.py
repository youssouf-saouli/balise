"""Downloads the ONISEP open data files listed on data.gouv.fr. Author: Youssouf SAOULI

One request per file. If a site refuses, the script stops with the address: nothing is worked around.
Writes data/manifest.json (address, date, licence, SHA-256) so a build can be traced to its sources.
"""
import hashlib
import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
CATALOGUE = "https://www.data.gouv.fr/api/1/datasets/{}/"
FILES = {  # local name: (data.gouv.fr dataset, format)
    "formations.json": ("ideo-formations-initiales-en-france", "json"),
    "fiches-formations.zip": ("ideo-fiches-formations", "zip"),
    "metiers.json": ("ideo-metiers-onisep", "json"),
    "fiches-metiers.zip": ("ideo-fiches-metiers", "zip"),
    "actions-sup.csv": ("ideo-actions-de-formation-initiale-univers-enseignement-superieur", "csv"),
    "actions-lycee.csv": ("ideo-actions-de-formation-initiale-univers-lycee", "csv"),
}
LICENCE = "odc-odbl"


def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": "study-guide-build/1.0"})
    with urllib.request.urlopen(request, timeout=300) as reply:
        return reply.read()


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    keep = "--keep" in sys.argv  # reuse files already downloaded
    manifest = {}
    for name, (slug, fmt) in FILES.items():
        meta = json.loads(get(CATALOGUE.format(slug)))
        if meta["license"] != LICENCE:
            sys.exit(f"{slug}: the licence is now {meta['license']!r}. Check it before using the data.")
        resource = next(r for r in meta["resources"] if r["format"] == fmt and "data.onisep.fr" in r["url"])
        path = RAW / name
        if not (keep and path.exists()):
            path.write_bytes(get(resource["url"]))
        manifest[name] = {
            "title": meta["title"], "page": f"https://www.data.gouv.fr/datasets/{slug}",
            "url": resource["url"], "updated": resource["last_modified"][:10],
            "licence": "ODbL 1.0", "producer": meta["organization"]["name"],
            "bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        }
        print(name, manifest[name]["updated"], manifest[name]["bytes"])
    (ROOT / "data" / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", "utf-8")


if __name__ == "__main__":
    main()
