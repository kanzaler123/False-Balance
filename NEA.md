# FY 2024 round-one grant recommendations

[nea.js](nea.js) preserves the 20 category headings and 1,288 recommended amounts in the order printed in the [NEA discipline report linked from its January 24, 2024 announcement](https://www.arts.gov/sites/default/files/FY24-RoundOne-DisciplineListReport-01.24.24.pdf). Together they total **$32,223,055**, matching the [announcement](https://www.arts.gov/news/press-releases/2024/national-endowment-arts-announces-more-32-million-arts-funding-organizations-nationwide).

Amounts are whole US dollars. The extract omits names, locations, project descriptions and recipient identifiers. It gives no evidence about fees, cost sharing, disbursements or who received funds. Any IDs, recipient matches, approvals and faults used in the experiment are simulated.

## Rebuild the extract

The experiment can use the two checked-in arrays offline. To check its source, save the linked discipline report as `release.pdf`. Run these commands beside `nea.js` and [extract_nea.py](extract_nea.py) with Python 3 and Poppler's `pdftotext` (tested with 24.04.0). Keep the downloaded PDF and text outside the submitted files because they contain names.

```sh
pdftotext -layout -enc UTF-8 release.pdf release.txt
python extract_nea.py release.txt > rebuilt.json
node -e "require('node:assert/strict').deepEqual(require('./rebuilt.json'),require('./nea.js').release)"
```

The comparison exits successfully without output for a match. The comparison includes order, category labels and every amount. The extractor checks the item count and dollar sum against each of the 20 section headers before emitting JSON.

The report prints 1,235 amounts at the start of individual lines and 18 translation fellowship amounts in parentheses. For the 35 creative writing entries on pages 170–171, the PDF lists recipients and a section total only. The extractor counts the entries and uses the [announced rate of $25,000 per fellow](https://www.arts.gov/news/press-releases/2024/national-endowment-arts-announces-more-32-million-arts-funding-organizations-nationwide). The result matches the printed $875,000 subtotal.

## Reconcile the categories

The middle 15 rows comprise the Grants for Arts Projects program, with 958 recommendations totaling $27,178,300. The other five categories match the program amounts in the announcement as well.

| Start page | Category | Entries | USD |
|---:|---|---:|---:|
| 2 | Challenge America | 257 | 2,570,000 |
| 35 | Artist Communities | 40 | 873,000 |
| 40 | Arts Education | 78 | 2,620,200 |
| 50 | Dance | 81 | 2,280,000 |
| 61 | Design | 42 | 1,235,000 |
| 67 | Folk & Traditional Arts | 47 | 1,312,000 |
| 73 | Literary Arts | 44 | 1,110,000 |
| 79 | Local Arts Agencies | 50 | 1,531,100 |
| 86 | Media Arts | 82 | 2,482,500 |
| 97 | Museums | 46 | 1,690,000 |
| 104 | Music | 125 | 3,257,500 |
| 120 | Musical Theater | 15 | 455,000 |
| 123 | Opera | 38 | 1,028,000 |
| 129 | Presenting & Multidisciplinary Works | 82 | 2,180,000 |
| 140 | Theater | 117 | 3,164,000 |
| 156 | Visual Arts | 71 | 1,960,000 |
| 166 | Research Grants in the Arts | 18 | 1,024,755 |
| 169 | Research Labs | 2 | 250,000 |
| 170 | Creative Writing Fellowships | 35 | 875,000 |
| 172 | Translation Fellowships | 18 | 325,000 |
| | **Total** | **1,288** | **32,223,055** |

## Compare the two published PDFs

A [second NEA discipline report](https://www.arts.gov/sites/default/files/FY24-RoundOne-DisciplineListReport-updated.pdf) has the same categories and counts. Both reports show January 18, 2024 in the footer. Comparing amounts by position finds one difference on page 40, the second entry under Arts Education (entry 299 overall, counting from one).

| PDF filename ending | Entry 299 | Arts Education | All categories |
|---|---:|---:|---:|
| `01.24.24.pdf` | $60,000 | $2,620,200 | $32,223,055 |
| `updated.pdf` | $50,000 | $2,610,200 | $32,213,055 |

The simulated join uses the version linked by the announcement. Select **NEA grants**, approve the simulated exceptions, open **Verify CSV**, then choose **Compare NEA reports**. The app compares the second extract by position while keeping all synthetic IDs and approved aliases fixed. This comparison establishes a difference between published amounts. It cannot establish a recipient's identity, the reason for the difference or a payment error.

To reproduce the comparison, save the second report as `updated.pdf` and run the following after the rebuild.

```sh
pdftotext -layout -enc UTF-8 updated.pdf updated.txt
python extract_nea.py updated.txt > updated.json
node -e "require('node:assert/strict').deepEqual(require('./updated.json'),require('./nea.js').updated)"
python -c "import json, pathlib; rows = lambda p: [(r['category'], v) for r in json.loads(pathlib.Path(p).read_bytes()) for v in r['amounts']]; a, b = rows('rebuilt.json'), rows('updated.json'); print(len(a), len(b), [(i, x, y) for i, (x, y) in enumerate(zip(a, b), 1) if x != y])"
```

The PDF SHA-256 values identify the source files used here.

| PDF filename ending | SHA-256 |
|---|---|
| `01.24.24.pdf` | `ece666cab0167d841a9a67e962a8a124db64d894d8c613d7d3a75d818cf10f29` |
| `updated.pdf` | `4a464ec557a72a83c36d4685e154943eb77431008319bc96678148fbde3ec1b2` |
