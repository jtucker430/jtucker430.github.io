"""
areas.py - Research areas, regions and entry ids for new publications.

Shared by add_publication.py and check_updates.py. The list of areas and
regions is read from _data/research_areas.yml, so a new area added there
shows up in the menus with no change here.
"""

from __future__ import annotations

import os
import re
import unicodedata

import yaml
from rich.prompt import Prompt

from config import REPO_ROOT

RESEARCH_AREAS_YAML = os.path.join(REPO_ROOT, "_data", "research_areas.yml")


def load_research_areas() -> dict:
    with open(RESEARCH_AREAS_YAML, "r", encoding="utf-8") as f:
        return yaml.safe_load(f)


# ---------------------------------------------------------------------------
# Entry ids
# ---------------------------------------------------------------------------

def _plain(text: str) -> str:
    """Lower case, accents removed, anything else turned into hyphens."""
    text = unicodedata.normalize("NFD", str(text))
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = text.replace("\u0142", "l").replace("\u0141", "L").replace("\u00f8", "o").replace("\u00df", "ss")
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def first_author_surname(authors: str) -> str:
    """Surname of the first author, from "Last, First, ..." or "First Last, ..."."""
    first = re.split(r",| and ", authors.strip(), maxsplit=1)[0].strip()
    if not first:
        return "tucker"
    if " " in first:          # "Megan A. Brown": the surname is the last word
        first = first.split()[-1]
    return _plain(first) or "tucker"


def make_pub_id(authors: str, year, title: str, existing_ids=()) -> str:
    """An id such as "waight-2026-state-media-control-influences".

    The id is used in links to the paper's entry on the Research page, so it
    holds only lower-case letters, digits and single hyphens, and it is not
    one that is already taken.
    """
    try:
        y = int(year)
    except (TypeError, ValueError):
        y = 0
    year_part = str(y) if 0 < y < 9990 else "nd"   # forthcoming papers have no year yet
    words = [w for w in _plain(title).split("-") if w]
    slug = "-".join(words[:5]) or "untitled"
    base = f"{first_author_surname(authors)}-{year_part}-{slug}"
    taken = set(existing_ids)
    candidate, n = base, 2
    while candidate in taken:
        candidate = f"{base}-{n}"
        n += 1
    return candidate


# ---------------------------------------------------------------------------
# Menus
# ---------------------------------------------------------------------------

def _numbers(raw: str, limit: int) -> list[int] | None:
    """Parse "3, 7" into [3, 7]; None when anything is not a number in range."""
    picked = []
    for part in raw.replace(";", ",").split(","):
        part = part.strip()
        if not part:
            continue
        if not part.isdigit() or not 1 <= int(part) <= limit:
            return None
        if int(part) not in picked:
            picked.append(int(part))
    return picked


def prompt_areas(console, research_areas: dict | None = None) -> dict:
    """Ask for the primary area, up to two secondary areas and one or two regions.

    Returns {"area": id, "also": [ids], "region": [ids]}.
    """
    ra = research_areas or load_research_areas()
    areas = sorted(ra["areas"], key=lambda a: a["order"])
    strands = {s["id"]: s["name"] for s in ra["strands"]}
    regions = ra["regions"]

    console.print("\n[bold]Research area[/bold] (where the paper is listed on the Research page)")
    last_strand = None
    for i, a in enumerate(areas, 1):
        if a["strand"] != last_strand:
            console.print(f"  [dim]{strands.get(a['strand'], a['strand'])}[/dim]")
            last_strand = a["strand"]
        console.print(f"  {i:2d}) {a['name']}")

    while True:
        picked = _numbers(Prompt.ask("Primary area (one number)"), len(areas))
        if picked and len(picked) == 1:
            primary = picked[0]
            break
        console.print("[yellow]Enter one number from the list.[/yellow]")

    while True:
        picked = _numbers(Prompt.ask("Secondary areas (up to two numbers, comma-separated; Enter for none)", default=""), len(areas))
        if picked is not None and len(picked) <= 2 and primary not in picked:
            also = picked
            break
        console.print("[yellow]Enter at most two numbers from the list, not the primary area.[/yellow]")

    console.print("\n[bold]Region[/bold]")
    for i, r in enumerate(regions, 1):
        console.print(f"  {i:2d}) {r['name']}")
    while True:
        picked = _numbers(Prompt.ask("Region (one or two numbers, comma-separated)"), len(regions))
        if picked and len(picked) <= 2:
            break
        console.print("[yellow]Enter one or two numbers from the list.[/yellow]")

    return {
        "area": areas[primary - 1]["id"],
        "also": [areas[i - 1]["id"] for i in also],
        "region": [regions[i - 1]["id"] for i in picked],
    }


def area_names(placement: dict, research_areas: dict | None = None) -> str:
    """One line for a preview: "Primary (also: A, B) · Region"."""
    ra = research_areas or load_research_areas()
    names = {a["id"]: a["name"] for a in ra["areas"]}
    regions = {r["id"]: r["name"] for r in ra["regions"]}
    line = names.get(placement.get("area"), "(none)")
    if placement.get("also"):
        line += " (also: " + ", ".join(names.get(a, a) for a in placement["also"]) + ")"
    if placement.get("region"):
        line += " · " + ", ".join(regions.get(r, r) for r in placement["region"])
    return line
