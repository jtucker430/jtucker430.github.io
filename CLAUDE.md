# tucker-academic-site

Joshua A. Tucker's academic website. Jekyll + Minimal Mistakes, served at https://jtucker430.github.io/.

**Pushing to `main` deploys the live site** (GitHub Actions, about 40 seconds). Do larger changes on a branch.

## Build locally

The system Ruby (2.6) on the default PATH cannot build the site. Use Homebrew Ruby:

```bash
PATH=/opt/homebrew/opt/ruby/bin:/opt/homebrew/lib/ruby/gems/4.0.0/bin:$PATH bundle exec jekyll build
```

Output goes to `_site/` (git-ignored). Changes to `_config.yml` need a fresh build.

## Where content lives

- `_data/publications.yml`: every paper and book. The Research page, the home page "Selected Recent Publications" list and the filters are generated from it.
- `_data/home_publications.yml`: which papers the home page list "Selected Recent Publications" shows. With its two lists empty, the list is the newest `count` papers. `always_show` keeps a paper on the list, `never_show` keeps one off (paper ids). Josh decides what goes in the two lists.
- `_data/research_areas.yml`: the research areas (grouped in strands) and the regions. The Research page filters, the research map on the home page and the menus in the update scripts read this file; nothing else lists the areas. For the map each area can also have `short` (a shorter name) and `map` (where its circle starts).
- `_data/paper_links.yml`: links between papers, drawn on the research map when a paper is pointed at. Each has two paper ids and a short `why` phrase. Josh reviews every link: do not add one without asking him.
- `_data/site_content.yml`: bio text, roles, awards, teaching, media mentions, books.
- `_commentary/*.md`: one file per commentary piece.
- `scripts/`: update scripts (`add_publication.py`, `add_from_url.py`, scanners), `areas.py` (area menus and entry ids, shared by them) and `check_data.py` (data check, also run by the deploy). Excluded from the published site in `_config.yml`.
- `_review/`: working files for Josh to review (for example the research-area workbook). Git-ignored, so it never reaches GitHub or the live site.
- `assets/Tucker_CV.pdf`: the CV. The home, CV and contact pages link to this one file; to update the CV, replace it.

## Rules for the data files

- **Order of papers.** `_includes/sorted_publications.html` sorts by `date` (YYYY-MM-DD) when present, otherwise by `year` alone. An entry with no `date` sorts below every dated entry of the same year. Give new papers a `date`. Forthcoming papers use `year: 9999`, `9998`, ... with `year_display: Forthcoming`.
- **Editing `publications.yml` by script.** Load with `yaml.safe_load` and write with `yaml.dump(..., allow_unicode=True, default_flow_style=False, sort_keys=False)`. That reproduces the file byte for byte, so the diff shows only real changes.
- **Editing `site_content.yml`.** It does not survive a load-and-dump unchanged. Edit it as text.
- **Areas and regions.** Every entry except books has `area` (one id from `research_areas.yml`), `also` (a list of zero, one or two more area ids) and `region` (a list of one or two region ids). A paper is listed under an area when the area is its `area` or in its `also`. The placements were reviewed by Josh paper by paper: do not change one without asking him.
- **Books on the map.** A book (`type: book`) is not on the Research page and has no `region`. It is on the research map when its entry has an `area` (and `also`): a dot with two white lines across it. A click opens `links.published` when the entry has one, else the book's link on the Books page (`site_content.yml`, same `id`: `open_access_url`, else `purchase_url`), else the Books page. Josh chose the areas of the four books (2027-01-02).
- **US 2020 FIES.** Josh's name for the US 2020 Facebook and Instagram Election Studies papers. They are not listed under the area "Public opinion" (his decision, 2027-01-01). A United States paper can go in any area of the Comparative strand: the US counts as a country like any other.
- **Ids.** An entry's `id` is used in links (`/research/?open=<id>`), and so are the area and region ids (`?area=`, `?region=`). Lower-case letters, digits and hyphens only. Do not rename an id that is live: links to it would break.
- **Data check.** Run `python3 scripts/check_data.py` after any change to the two data files, `paper_links.yml` or `home_publications.yml`. The deploy runs it before the build and stops if it fails, leaving the current site online.
- **DOIs.** Before adding or changing a DOI, look it up (Crossref: `https://api.crossref.org/works/<doi>`) and confirm the title and authors match the entry.

## Testing a change

1. Build (command above).
2. Serve `_site/` (`python3 -m http.server 4173 --directory _site`) and open it in headless Chrome. `playwright-core` with `channel: 'chrome'` uses the installed Chrome; no browser download needed.
3. For any change to the Research page, its filters or the two data files: click every Area, Type and Region button and compare the visible papers with the set computed directly from the data files. All must match. The test for this is in `_review/tools/` (git-ignored, on Josh's machine): `areas_expected.py` writes the expected sets, `areas_filter_test.js` drives the page (every button, every pair of filters, search, links with filters, opening each paper, phone layout). For any change to the research map on the home page (`assets/js/research-map.js`, the map section of `_layouts/home-custom.html`), the areas file or `paper_links.yml`, also run the map test in the same folder: `map_expected.py` writes the expected state (run it twice, once for the site's own links and once with `example_links.json`), `map_test.js` checks every dot (area, color, mark, link), the layout at several widths, what lights up when each paper and each area is pointed at, the clicks (paper, entry on the Research page, area), the move between the two views, the keyboard, touch, reduced motion and the page without JavaScript. The command line is in the comment at the top of `map_test.js`. For any change to the home page list "Selected Recent Publications" (its part of `_layouts/home-custom.html`, `home_publications.yml`), run `home_list_test.py <repo_root> <scratch_dir>` from the same folder: it builds scratch copies of the site with several settings and compares the list on the page with the list computed from the data. If `_review/tools/` is missing, write the tests again; do not skip them.
4. Look at screenshots at desktop (1280 px) and phone (390 px) widths.

## Common Mistakes — NEVER Repeat

| Date | Error | Lesson |
|------|-------|--------|
| 2026-12-29 | The topic filter matched tags by substring, so "AI" also returned every "Foreign Influence Campaigns" paper ("camp**ai**gns"). It went unnoticed for months | Match whole tags. After any change to filtering, run the click-every-button test against the built page |
| 2026-12-29 | A newly added paper carried another paper's DOI and had no `date`. It linked to the wrong article and sorted below older papers, so it never reached the home page | After adding a paper, check the DOI's Crossref title against the entry and give the entry a `date` |
| 2026-12-29 | `scripts/` was not in the `_config.yml` exclude list, so the update scripts were published on the live site | Any new top-level file or folder that is not site content goes in `exclude:` |
| 2026-12-29 | Screenshots taken right after page load came out blank | The theme fades pages in. Wait about 1 second after load before a screenshot |
| 2026-12-29 | Five papers were listed under working-paper titles ("Follow the Leader", "The Dynamics of Dissent", ...) and had no link; one also had the wrong volume and pages | Take the title, volume and pages from Crossref when adding a paper. When a new CV arrives, compare its titles with `publications.yml` and settle each difference against Crossref (the CV was wrong as often as the site) |
| 2026-12-29 | Text pulled from the CV PDF with `pdfplumber` lost the spaces between words, so a title comparison reported dozens of false mismatches | Compare titles with every non-alphanumeric character removed, spaces included |
| 2026-12-29 | Shell commands that name `scripts/add_publication.py` were refused by the privacy hook (the script sends a contact address in its request header). The same happens for a command that names the scanner scripts, or that only contains one of those file names in its text | Read and edit those scripts, and any file whose text names them, with the file tools. Keep shared logic in modules that can be tested on their own (`areas.py`, `check_data.py`), and ask Josh to run the interactive scripts himself |
| 2026-12-30 | Ids made by the update scripts were `tucker-<year>-<title cut at 50 characters>`: wrong first author, and one ended in a hyphen. Thirteen ids had to be renamed before ids went into links | New ids come from `make_pub_id` in `scripts/areas.py` (first author's surname, year, first five title words). `check_data.py` rejects an id that is not clean |
| 2026-12-31 | Josh's browser kept its old copy of `research-map.js` after a rebuild, so the preview showed the old click behavior while the tests (a fresh browser each run) passed. The same would have happened to visitors after a deploy | The Research scripts and `custom.css` are loaded with `?v=<build time>`. Load any new script or stylesheet the same way. A test in a fresh browser does not show what a returning visitor gets |
| 2026-12-30 | A paper's volume, pages or author spelling on the site and CV stayed at the values entered when it first appeared online (Waight et al. "pp.1-9", "Yildrim") | When touching an entry for any reason, compare it with its Crossref record and report the differences |
| 2027-01-01 | On the research map, a line between two linked papers in the same circle was hidden behind the circle's white disc. The map test passed, because it read the line's attributes (present, opacity above 0.8) and not what was painted | To check that something is visible, ask the browser what is painted at that point (`document.elementsFromPoint`), and look at a picture made with realistic data (the first pictures with real draft links showed it at once) |
| 2027-01-01 | After 27 papers gained links, the map test crashed: it picked the fourth paper without a link (only one was left), and on the phone it tapped a dot that had scrolled off the screen. The site itself was fine | A test must not assume a count in the data (take the item that exists, and fail with a clear message if there is none), and must scroll a target into view before tapping it. When a test fails after a data change, check whether the page or the test is wrong before touching the page |
