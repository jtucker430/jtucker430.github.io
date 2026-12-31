"""
check_data.py - Check _data/publications.yml and _data/research_areas.yml.

Run before every build. The deploy workflow runs it too: if a check fails the
site is not rebuilt and the version already online stays up.

Usage:
    python3 scripts/check_data.py            # checks the repo this file is in
    python3 scripts/check_data.py <repo dir>

Exit status 0 when everything passes, 1 when anything fails. Needs PyYAML only.
"""

from __future__ import annotations

import os
import re
import sys
from collections import Counter

import yaml

PUB_TYPES = {"journal_article", "working_paper", "under_review", "book_chapter", "book", "other"}
ID_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
DOI_RE = re.compile(r"^10\.\d{4,9}/\S+$")
DATE_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")


def check(repo: str) -> list[str]:
    problems: list[str] = []

    with open(os.path.join(repo, "_data", "research_areas.yml"), encoding="utf-8") as f:
        ra = yaml.safe_load(f)
    with open(os.path.join(repo, "_data", "publications.yml"), encoding="utf-8") as f:
        pubs = yaml.safe_load(f)

    # ---- research_areas.yml ----
    strand_ids = [s.get("id") for s in ra.get("strands", [])]
    area_ids = [a.get("id") for a in ra.get("areas", [])]
    region_ids = [r.get("id") for r in ra.get("regions", [])]
    for label, ids in (("strand", strand_ids), ("area", area_ids), ("region", region_ids)):
        if not ids:
            problems.append(f"research_areas.yml: no {label}s defined")
        for i, n in Counter(ids).items():
            if n > 1:
                problems.append(f"research_areas.yml: {label} id '{i}' is used {n} times")
            if not isinstance(i, str) or not ID_RE.match(i):
                problems.append(f"research_areas.yml: {label} id {i!r} must be lower-case letters, digits and hyphens")
    for a in ra.get("areas", []):
        for key in ("name", "description", "strand", "order"):
            if a.get(key) in (None, ""):
                problems.append(f"research_areas.yml: area '{a.get('id')}' has no {key}")
        if a.get("strand") not in strand_ids:
            problems.append(f"research_areas.yml: area '{a.get('id')}' names unknown strand {a.get('strand')!r}")
    for group in ("strands", "regions"):
        for item in ra.get(group, []):
            if not item.get("name"):
                problems.append(f"research_areas.yml: {group[:-1]} '{item.get('id')}' has no name")
    # The research map draws each strand in its color.
    for st in ra.get("strands", []):
        color = st.get("color")
        if not isinstance(color, str) or not re.match(r"^#[0-9a-fA-F]{6}$", color):
            problems.append(f"research_areas.yml: strand '{st.get('id')}' needs a color such as \"#257de0\" (found {color!r})")

    areas, regions = set(area_ids), set(region_ids)

    # ---- publications.yml ----
    ids = Counter(p.get("id") for p in pubs)
    for i, n in ids.items():
        if n > 1:
            problems.append(f"id '{i}' is used by {n} entries")

    for p in pubs:
        pid = p.get("id")
        where = f"{pid}:"
        if not isinstance(pid, str) or not ID_RE.match(pid):
            problems.append(f"{pid!r}: id must be lower-case letters, digits and hyphens (it is used in links)")
        for key in ("title", "authors"):
            if not p.get(key):
                problems.append(f"{where} no {key}")
        if not isinstance(p.get("year"), int):
            problems.append(f"{where} year must be a number, found {p.get('year')!r}")
        if p.get("type") not in PUB_TYPES:
            problems.append(f"{where} unknown type {p.get('type')!r}")
        if p.get("date") not in (None, "") and not DATE_RE.match(str(p["date"])):
            problems.append(f"{where} date must be YYYY-MM-DD, found {p['date']!r}")
        if p.get("doi") and not DOI_RE.match(str(p["doi"])):
            problems.append(f"{where} DOI is not well formed: {p['doi']!r} (give the identifier only, starting with 10.)")
        if not isinstance(p.get("links", {}), dict):
            problems.append(f"{where} links must be a set of named links")

        if p.get("type") == "book":
            continue

        # Every paper needs a place on the Research page.
        area, also, region = p.get("area"), p.get("also"), p.get("region")
        if area not in areas:
            problems.append(f"{where} area {area!r} is not an area id in research_areas.yml")
        if not isinstance(also, list):
            problems.append(f"{where} 'also' must be a list (use [] for none)")
        else:
            if len(also) > 2:
                problems.append(f"{where} more than two secondary areas")
            if len(set(also)) != len(also):
                problems.append(f"{where} a secondary area is listed twice")
            if area in also:
                problems.append(f"{where} the primary area is also listed as a secondary area")
            for a in also:
                if a not in areas:
                    problems.append(f"{where} secondary area {a!r} is not an area id in research_areas.yml")
        if not isinstance(region, list) or not 1 <= len(region) <= 2:
            problems.append(f"{where} 'region' must list one or two regions")
        else:
            if len(set(region)) != len(region):
                problems.append(f"{where} a region is listed twice")
            for r in region:
                if r not in regions:
                    problems.append(f"{where} region {r!r} is not a region id in research_areas.yml")

    # One DOI, one paper. The same goes for the main links.
    dois: dict[str, list[str]] = {}
    links: dict[str, list[str]] = {}
    for p in pubs:
        if p.get("doi"):
            dois.setdefault(str(p["doi"]).lower(), []).append(p.get("id"))
        for key in ("published", "preprint"):
            url = (p.get("links") or {}).get(key)
            if url:
                links.setdefault(url.rstrip("/").lower(), []).append(p.get("id"))
    for doi, owners in dois.items():
        if len(owners) > 1:
            problems.append(f"DOI {doi} is on more than one entry: {', '.join(owners)}")
    for url, owners in links.items():
        if len(set(owners)) > 1:
            problems.append(f"link {url} is on more than one entry: {', '.join(sorted(set(owners)))}")

    return problems


def main() -> int:
    repo = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    problems = check(repo)
    if problems:
        print(f"check_data: {len(problems)} problem(s) found")
        for line in problems:
            print("  - " + line)
        return 1
    print("check_data: all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
