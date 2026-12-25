"""Turns the raw ONISEP files into the compact JSON the site uses. Author: Youssouf SAOULI

Nothing is written by hand or guessed here: a missing field stays empty.
Outputs: data/tmp/corpus.json (text to index), web/data/jobs.json, courses.json, region/*.json, meta.json
"""
import collections
import csv
import html
import io
import json
import re
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT, TMP = ROOT / "data" / "raw", ROOT / "web" / "data", ROOT / "data" / "tmp"

# Position on a common ladder: 0 = in 3e, 3 = baccalaureate, 3 + n = bac + n.
RANK = {"3E": 0, "4E": 0, "diplôme national du brevet": 0, "sans diplôme": 0, "seconde": 1, "1re": 2,
        "CAP ou équivalent": 2, "CAP ou équivalent + 1 an": 3, "bac ou équivalent": 3,
        **{f"bac + {n}": 3 + n for n in range(1, 9)}, "bac + 9 et plus": 12}

EXAMPLES = (171, 9, 885)  # job sheets shown on the empty signpost: vet, carpenter, game designer
AFTER_CAP = {"brevet professionnel"}  # prepared over two years by people who already hold a CAP


def clean(text):
    text = html.unescape(re.sub(r"<[^>]+>", " ", html.unescape(text or "")))
    return re.sub(r"\s+", " ", text).strip()


def number(url):
    """'https://…/slug/FOR.1251' or 'FOR.1251' -> 1251"""
    match = re.search(r"\.(\d+)$", url or "")
    return int(match.group(1)) if match else None


def years(text):
    """Longest whole number of years in a duration label, or None ('2 ans' -> 2, '10 mois' -> 1)."""
    if found := re.findall(r"(\d+)\s*an", text or ""):
        return max(map(int, found))
    return 1 if re.search(r"mois|semaine|jour", text or "") else None


def entry_rank(exit_label, duration, kind=""):
    """Level usually needed to start = exit level minus length. An estimate, shown as such on the site."""
    top, length = RANK.get(exit_label), years(duration)
    if top is None or length is None:
        return None
    if exit_label == "CAP ou équivalent":  # a one-year CAP is open to people who already hold a diploma
        return 0 if length >= 2 else 2
    if exit_label == "CAP ou équivalent + 1 an":
        return 2
    if kind == "baccalauréat professionnel":  # chosen at the end of 3e, through its 2de professionnelle
        return 0
    if kind in AFTER_CAP:
        return max(2, top - length)
    return max(0, top - length)


def teaser(text, limit=150):
    """Short extract used like a search snippet; the full text stays on onisep.fr."""
    text = clean(text)
    if len(text) <= limit:
        return text
    return text[:limit].rsplit(" ", 1)[0].rstrip(" ,;:(«") + "…"


def slug(text):
    text = unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def xml(name):
    with zipfile.ZipFile(RAW / name) as archive:
        return ET.fromstring(archive.read(archive.namelist()[0]))


def domains(text):
    return sorted({part.strip() for part in (text or "").split("|") if part.strip()})


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), "utf-8")
    return path.stat().st_size


def read_places(known):
    """Where each course is taught: one entry per (course, school), grouped by region."""
    regions = collections.defaultdict(lambda: {"schools": {}, "courses": collections.defaultdict(list)})
    seen, unknown = set(), 0
    for name in ("actions-sup.csv", "actions-lycee.csv"):
        with io.open(RAW / name, encoding="utf-8-sig", newline="") as handle:
            for row in csv.DictReader(handle, delimiter=";"):
                course, school = number(row["FOR URL et ID Onisep"]), number(row["ENS URL et ID Onisep"])
                region = row["ENS région"].strip()
                if course not in known or school is None or not region:
                    unknown += 1
                    continue
                key = (course, school, row["AF durée cycle standard"], row["AF coût scolarité"])
                if key in seen:
                    continue
                seen.add(key)
                box = regions[region]
                box["schools"].setdefault(school, [
                    school, clean(row["Lieu d'enseignement (ENS) libellé"]), row["ENS commune"].strip(),
                    row["ENS département"].strip(), row["ENS statut"].strip(), clean(row["ENS hébergement"]),
                    clean(row["ENS accessibilité"])])
                box["courses"][course].append([school, row["AF durée cycle standard"], clean(row["AF coût scolarité"]),
                                               row["AF date de modification"]])
    return regions, unknown


def is_public(school):
    return school[4] == "public"


def has_boarding(school):
    return school[5].startswith("internat")


def main():
    manifest = json.loads((ROOT / "data" / "manifest.json").read_text("utf-8"))
    corpus = {"jobs": [], "courses": []}

    # Courses: the complete list, enriched with the detailed sheet when there is one
    sheets = {number(s.findtext("identifiant")): s for s in xml("fiches-formations.zip")}
    listing = {number(r["url_et_id_onisep"]): r for r in json.loads((RAW / "formations.json").read_text("utf-8"))}
    listing.pop(None, None)
    regions, unknown = read_places(listing)
    region_names = sorted(regions)

    # Jobs
    register = json.loads((RAW / "metiers.json").read_text("utf-8"))
    job_domains = {number(r["lien_site_onisepfr"]): r["domainesous-domaine"] for r in register}
    changed = {number(r["lien_site_onisepfr"]): r["date_de_modification"] for r in register}
    jobs, interests = [], {}
    sheets_jobs = sorted(xml("fiches-metiers.zip"), key=lambda s: number(s.findtext("identifiant")))
    for sheet in sheets_jobs:
        for item in sheet.iter("centre_interet"):
            interests[item.findtext("id")] = clean(item.findtext("libelle"))
    interest_ids = sorted(interests, key=lambda i: slug(interests[i]))
    for sheet in sheets_jobs:
        ident = number(sheet.findtext("identifiant"))
        male, female = clean(sheet.findtext("libelle_masculin")), clean(sheet.findtext("libelle_feminin"))
        name = male if male == female else f"{male} / {female}"
        level = clean(sheet.findtext("niveau_acces_min/libelle"))
        required = sorted({number(i.findtext("id")) for i in sheet.iter("formation_min_requise")} & listing.keys())
        likes = [clean(i.findtext("libelle")) for i in sheet.iter("centre_interet")]
        sectors = [clean(i.findtext("libelle")) for i in sheet.iter("secteur_activite")]
        synonyms = [" ".join(clean(s.findtext(t)) for t in ("libelle_masculin", "libelle_feminin", "nom_metier"))
                    for s in sheet.iter("synonyme")]
        jobs.append({"id": ident, "n": name, "t": teaser(sheet.findtext("accroche_metier")), "l": level,
                     "r": RANK.get(level), "i": [interest_ids.index(i.findtext("id")) for i in sheet.iter("centre_interet")],
                     "d": domains(job_domains.get(ident)), "c": required, "u": sheet.findtext("modification_date") or changed.get(ident) or sheet.findtext("creation_date") or ""})
        corpus["jobs"].append({
            "id": ident, "title": f"{male} {female}", "alt": " ".join(synonyms),
            "tags": " ".join(likes + domains(job_domains.get(ident)) + sectors),
            "summary": clean(sheet.findtext("accroche_metier")) + " " + clean(sheet.findtext("format_court")),
            "body": " ".join(clean(sheet.findtext(t)) for t in ("nature_travail", "condition_travail", "competences"))})

    jobs_of = collections.defaultdict(set)
    for job in jobs:
        for course in job["c"]:
            jobs_of[course].add(job["id"])
    known_jobs = {job["id"] for job in jobs}

    courses = []
    for ident, row in sorted(listing.items()):
        sheet = sheets.get(ident)
        if sheet is not None:
            jobs_of[ident] |= {number(m.findtext("id")) for m in sheet.iterfind("metiers_formation/metier")} & known_jobs
        mask, flags, count = 0, 0, 0
        for index, region in enumerate(region_names):
            places = {p[0] for p in regions[region]["courses"].get(ident, [])}
            if places:
                mask |= 1 << index
                count += len(places)
                for place in places:
                    school = regions[region]["schools"][place]
                    flags |= (1 if is_public(school) else 0) | (2 if has_boarding(school) else 0) \
                        | (4 if is_public(school) and has_boarding(school) else 0)
        exit_label, kind = row["niveau_de_sortie_indicatif"], clean(row["libelle_type_formation"])
        label = clean(row["libelle_formation_principal"])
        courses.append({"id": ident, "n": label, "g": row["sigle_formation"] or "", "k": kind, "y": row["duree"] or "",
                        "l": exit_label, "r": RANK.get(exit_label), "e": entry_rank(exit_label, row["duree"], kind),
                        "m": mask, "f": flags, "p": count, "j": sorted(jobs_of[ident]), "u": row["date_de_modification"] or row["date_creation"] or ""})
        corpus["courses"].append({
            "id": ident, "title": label, "alt": f"{row['sigle_formation'] or ''} {row['sigle_type_formation'] or ''} {kind}",
            "tags": " ".join(domains(row["domainesous-domaine"])),
            "summary": clean(sheet.findtext("descriptif_format_court")) if sheet is not None else "", "body": ""})

    write(TMP / "corpus.json", corpus)
    print("jobs", len(jobs), write(OUT / "jobs.json", jobs))
    print("courses", len(courses), write(OUT / "courses.json", courses))
    for region in region_names:
        box = regions[region]
        order = {school: i for i, school in enumerate(sorted(box["schools"]))}
        size = write(OUT / "region" / f"{slug(region)}.json", {
            "schools": [box["schools"][s] for s in order],
            "courses": {str(c): [[order[p[0]], *p[1:]] for p in places] for c, places in sorted(box["courses"].items())}})
        print("  ", region, len(order), size)
    write(OUT / "meta.json", {
        "regions": [[slug(r), r] for r in region_names], "interests": [interests[i] for i in interest_ids],
        "counts": {"jobs": len(jobs), "courses": len(courses), "located": sum(c["p"] > 0 for c in courses),
                   "schools": len({s for r in regions.values() for s in r["schools"]})},
        "examples": [job for wanted in EXAMPLES for job in jobs if job["id"] == wanted],
        "updated": max(f["updated"] for f in manifest.values()),
        "sources": [{k: f[k] for k in ("title", "page", "updated", "licence")} for f in manifest.values()]})
    print("rows without a known course, school or region:", unknown)


if __name__ == "__main__":
    main()
