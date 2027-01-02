"""
check_data.py - Check _data/publications.yml, _data/research_areas.yml,
_data/paper_links.yml and _data/home_publications.yml.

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
    # The research map: an optional short name and starting point per area.
    for a in ra.get("areas", []):
        if "short" in a and (not isinstance(a["short"], str) or not a["short"].strip()):
            problems.append(f"research_areas.yml: area '{a.get('id')}' has an empty short name (remove the line or give a name)")
        if "map" in a:
            m = a["map"]
            ok = (isinstance(m, list) and len(m) == 2
                  and all(isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v <= 100 for v in m))
            if not ok:
                problems.append(f"research_areas.yml: area '{a.get('id')}' map must be two numbers from 0 to 100, such as [52, 49] (found {m!r})")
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

        # A book is not on the Research page. It is on the research map when it
        # has an area (with `also`, and no region).
        is_book = p.get("type") == "book"
        if is_book and "area" not in p and "also" not in p:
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
        if is_book:
            if "region" in p:
                problems.append(f"{where} a book has no region (books are not on the Research page)")
        elif not isinstance(region, list) or not 1 <= len(region) <= 2:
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

    # ---- paper_links.yml (optional): links between papers on the research map ----
    links_path = os.path.join(repo, "_data", "paper_links.yml")
    if os.path.exists(links_path):
        with open(links_path, encoding="utf-8") as f:
            plinks = yaml.safe_load(f)
        if plinks is None:
            plinks = []
        if not isinstance(plinks, list):
            problems.append("paper_links.yml: must be a list of links (use [] for none)")
            plinks = []
        paper_ids = {p.get("id") for p in pubs if p.get("type") != "book"}
        seen: set[frozenset] = set()
        for n, link in enumerate(plinks, start=1):
            where = f"paper_links.yml: link {n}"
            if not isinstance(link, dict):
                problems.append(f"{where} must have a, b and why")
                continue
            a, b, why = link.get("a"), link.get("b"), link.get("why")
            for side, pid in (("a", a), ("b", b)):
                if pid not in paper_ids:
                    problems.append(f"{where}: {side} is {pid!r}, which is not the id of a paper in publications.yml")
            if a is not None and a == b:
                problems.append(f"{where}: links {a!r} to itself")
            elif a in paper_ids and b in paper_ids:
                pair = frozenset((a, b))
                if pair in seen:
                    problems.append(f"{where}: {a} and {b} are already linked by an earlier entry")
                seen.add(pair)
            if not isinstance(why, str) or not why.strip():
                problems.append(f"{where}: needs a 'why' phrase")
            elif len(why) > 90:
                problems.append(f"{where}: 'why' is {len(why)} characters; keep it to 90 or fewer")
            if "strong" in link and not isinstance(link["strong"], bool):
                problems.append(f"{where}: 'strong' must be true or false")

    # ---- home_publications.yml (the "Selected Recent Publications" list; optional) ----
    home_path = os.path.join(repo, "_data", "home_publications.yml")
    if os.path.exists(home_path):
        with open(home_path, encoding="utf-8") as f:
            home = yaml.safe_load(f)
        if not isinstance(home, dict):
            problems.append("home_publications.yml: must have count, always_show and never_show")
            home = {}
        for key in home:
            if key not in ("count", "always_show", "never_show"):
                problems.append(f"home_publications.yml: unknown setting {key!r} (use count, always_show, never_show)")
        count = home.get("count", 5)
        if not isinstance(count, int) or isinstance(count, bool) or not 1 <= count <= 20:
            problems.append(f"home_publications.yml: count must be a whole number from 1 to 20 (found {count!r})")
            count = 5
        paper_ids = {p.get("id") for p in pubs if p.get("type") != "book"}
        lists: dict[str, list] = {}
        for key in ("always_show", "never_show"):
            value = home.get(key)
            if value is None:
                value = []
            if not isinstance(value, list):
                problems.append(f"home_publications.yml: {key} must be a list of paper ids (use [] for none)")
                value = []
            lists[key] = value
            for pid, n in Counter(str(v) for v in value).items():
                if n > 1:
                    problems.append(f"home_publications.yml: {key} lists '{pid}' {n} times")
            for pid in value:
                if pid not in paper_ids:
                    problems.append(f"home_publications.yml: {key} has {pid!r}, which is not the id of a paper in publications.yml")
        for pid in lists["always_show"]:
            if pid in lists["never_show"]:
                problems.append(f"home_publications.yml: '{pid}' is in both always_show and never_show")
        if len(lists["always_show"]) > count:
            problems.append(f"home_publications.yml: always_show has {len(lists['always_show'])} papers but count is {count}")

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
