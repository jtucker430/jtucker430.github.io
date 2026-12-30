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

- `_data/publications.yml`: every paper and book. The Research page, the home page "Recent Publications" list and the filters are generated from it.
- `_data/site_content.yml`: bio text, roles, awards, teaching, media mentions, books.
- `_commentary/*.md`: one file per commentary piece.
- `scripts/`: update scripts (`add_publication.py`, `add_from_url.py`, scanners). Excluded from the published site in `_config.yml`.
- `_review/`: working files for Josh to review (for example the research-area workbook). Git-ignored, so it never reaches GitHub or the live site.
- `assets/Tucker_CV.pdf`: the CV. The home, CV and contact pages link to this one file; to update the CV, replace it.

## Rules for the data files

- **Order of papers.** `_includes/sorted_publications.html` sorts by `date` (YYYY-MM-DD) when present, otherwise by `year` alone. An entry with no `date` sorts below every dated entry of the same year. Give new papers a `date`. Forthcoming papers use `year: 9999`, `9998`, ... with `year_display: Forthcoming`.
- **Editing `publications.yml` by script.** Load with `yaml.safe_load` and write with `yaml.dump(..., allow_unicode=True, default_flow_style=False, sort_keys=False)`. That reproduces the file byte for byte, so the diff shows only real changes.
- **Editing `site_content.yml`.** It does not survive a load-and-dump unchanged. Edit it as text.
- **DOIs.** Before adding or changing a DOI, look it up (Crossref: `https://api.crossref.org/works/<doi>`) and confirm the title and authors match the entry.

## Testing a change

1. Build (command above).
2. Serve `_site/` (`python3 -m http.server 4173 --directory _site`) and open it in headless Chrome. `playwright-core` with `channel: 'chrome'` uses the installed Chrome; no browser download needed.
3. For any change to the Research page filters: click every filter button and compare the visible papers with the set computed directly from `publications.yml`. All must match.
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
| 2026-12-29 | Shell commands that name `scripts/add_publication.py` were refused by the privacy hook (the script sends a contact address in its request header) | Read and edit that script with the file tools, test new logic in a standalone copy, and ask Josh to run the script itself |
