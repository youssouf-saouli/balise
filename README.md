<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.png"><img src="docs/brand/logo-light.png" alt="Balise" height="72"></picture></p>

# Balise: where does what you like lead?

🇫🇷 [Version française](README.fr.md)

**[Open the site](https://youssouf-saouli.github.io/balise/)**, nothing to install.

![Home page with an input and a signpost showing jobs and years of study](docs/screenshots/desktop-en-home.png)

A free website by **Youssouf SAOULI** that helps students in France find jobs and courses. They say what they like, their level, region and constraints. The site answers with real sheets from **Onisep** open data:

- jobs on a signpost, with the years of study needed from the student's level;
- the courses that lead there: open now, later, or to change direction;
- schools by region, with status, boarding and published cost;
- a link to the official sheet, with its date, for every job and course.

When nothing matches, it says so. English and French. A *balise* is a trail marker in French.

## Run it on your computer

- **Windows:** double-click `scripts/run.bat`
- **macOS / Linux:** `./scripts/run.sh`

It opens http://localhost:8095. Only Python is needed. Beginner guide: [INSTALL.md](docs/INSTALL.md).

## Data

1,148 jobs, 5,758 courses (4,404 with a known place) and 9,339 schools, version of **1 December 2026**, ODbL 1.0 licence. Details: [DATA-LICENSES.md](docs/DATA-LICENSES.md).

## Search quality

The search runs in the browser. Four methods were compared on hand-labelled questions (`eval/questions.json`). Share of questions with a right answer in the first five results:

| Method | Test: 33 jobs | Test: 12 courses | Final check: 20 jobs | Final check: 5 courses |
|---|---|---|---|---|
| TF-IDF (baseline) | 97% | 50% | 55% | 40% |
| **BM25F + lexicon (used)** | **94%** | **92%** | **65%** | **80%** |
| Latent semantic analysis | 94% | 50% | 70% | 80% |
| BM25F + semantic analysis | 97% | 75% | 65% | 80% |

These are first runs on questions not used for tuning. The first test showed that the "nothing found" rule refused 8 real questions out of 45, so it was replaced by three answers: match, partial match with a warning, nothing. In the final check, that version still refused 4 real questions out of 25, all in English, and answered 2 off-topic ones out of 10 without a warning. The English lexicon was widened after that, and no new unseen set has been run since.

The sets are small, and no guidance counsellor reviewed the labels. BM25F was kept because it finds courses better and needs no extra vectors to download.

## Privacy and fairness

- The search runs in the browser: the question is not sent, not stored, not in the address. Only the optional AI button sends it, to Groq, and the page says so. No account, no cookie, no visit statistics.
- The page asks students not to type names or contact details, and stops the search when it spots some.
- Words about gender or origin are ignored. Automated tests check that they do not change the results.

## Limits

- Apprenticeship places are not in Onisep's open data; the site links to the official catalogue.
- "Open from your level" is an estimate (final level minus length), not an admission rule.
- Unusual wording and English questions work less well.

## How it works

```
pipeline/download.py   official files, licence check, SHA-256
pipeline/extract.py    raw files -> web/data/*.json
pipeline/index.mjs     search index (BM25F)
web/                   the site: HTML, CSS, plain JavaScript modules
web/js/search.js       search engine, shared by the site, the tests and the evaluation
api/ask.js             optional AI summary (Groq), off without a key
eval/                  labelled questions, comparison, results
tests/                 node --test
```

Rebuild the data (about 70 MB to download) and run the tests, with Node 22 or newer:

```bash
python3 pipeline/download.py && python3 pipeline/extract.py && node pipeline/index.mjs
npm test
```

Compare the methods: `pip install -r eval/requirements.txt`, then `node eval/run.mjs dev --export && python3 eval/lsa.py && node eval/run.mjs test`.

## Put it online for free

Every push runs the tests, then publishes `web/` with GitHub Pages (`.github/workflows/pages.yml`). In your copy, choose **Settings > Pages > Source: GitHub Actions** once.

**Optional AI summary.** GitHub Pages cannot run a server, so the page calls `api/ask.js` on Vercel. For your own copy, import the repository there with no build command, and set `GROQ_API_KEY` and `GROQ_MODEL` in Vercel's environment variables. A button then appears. Facts come from the published sheets, lines without a valid source number are removed, and each visitor gets about 5 tries a day (counted in memory, so approximate).

## Licence

Code: [MIT](LICENSE). Data: ODbL 1.0.
