# False Balance

**Code Olympics Winter Championship 2026 · Endurance**

Six awards. Six transfers. $500 on both sides. Who got left out?

[**Download the standalone HTML**](https://github.com/kanzaler123/False-Balance/releases/latest/download/False-Balance.html) · [**Download the complete ZIP**](https://github.com/kanzaler123/False-Balance/archive/refs/heads/main.zip) · [Example files](examples/)

Save `False-Balance.html` and open it in a modern browser. If your browser shows the source, use **Save link as** or extract the ZIP and double-click `index.html`. The whole demo works offline. No install, account, API key or payment connection.

![The six original awards traced to six transfers. A01 and A04 have no transfer while A02 and A03 each branch into two.](preview.png)

## Try it in a minute

1. Expand **A02**. Lines 2 and 3 in the directory both matched W02. A01 and A04 disappeared entirely. The missing $40 + $90 exactly cancels the extra $55 + $75.
2. Select **Review 4 exceptions**. Inspect the four approval references, then choose **Apply approvals**. Download **Batch CSV** and **Audit JSON**. The originals stay unchanged.
3. Open **Verify CSV**. Drop the downloaded file back in. Click **Swap two destinations** to check a copy with A05 and A06 reversed. Six unique award IDs and $500 still pass the simple checks. Two destination mismatches now block the copy. **Restore & recheck** returns to the original export.
4. Open **Experiments** and try a different match pattern. The simulation cannot approve or export. Return to the original batch at any time.

**What a pass means.** The batch agrees with the supplied awards, directory and approvals. The tool cannot authenticate approvals, confirm that an alias belongs to a winner, detect a consistently wrong source, or confirm a bank transfer. All examples are synthetic. No payments are made.

## Two reproducible experiments

| Change | Cases | Pass simple checks | Still wrong |
| --- | ---: | ---: | ---: |
| Give each winner 0, 1 or 2 directory matches | 729 | 7 | 6 |
| Permute all six approved destinations | 720 | 720 | 719 |

The first experiment keeps the row count and total fixed. The original pattern is `0 2 2 0 1 1`. Only `1 1 1 1 1 1` has the correct multiplicity for every award. The second keeps every award ID, winner and amount intact. Each permutation goes through CSV serialization and row-level verification. Only the original mapping succeeds. These counts describe the six-row example only. They give no estimate of real payout error rates.

## Review another batch

Open **Import CSV** to download examples or load the first two files. Load approvals last if exceptions exist. Replacing either source clears earlier approvals, downloads and review results. Choose **Verify CSV** after resolving the source ledger to check any candidate.

| File | Exact headers | Rule |
| --- | --- | --- |
| [awards.csv](examples/awards.csv) | `award_id,winner_id,amount_usd` | Unique award ID. One winner can earn several awards. |
| [directory.csv](examples/directory.csv) | `winner_id,payout_alias` | Accept a single match. Even identical duplicate entries require approval. |
| [approvals.csv](examples/approvals.csv) | `winner_id,approved_alias,reference` | One referenced decision per exceptional winner. A missing entry can be added. Multiple matches require one of the listed aliases. |
| [batch.csv](examples/correct.csv) | `award_id,winner_id,amount_usd,payout_alias` | Exactly one row per original award. Row order is irrelevant to verification. |

- Use UTF-8 with optional BOM, LF or CRLF, and a header containing each expected column once in any order. Quote commas and double embedded quotes. Each record occupies one physical line. No blank rows. Only approvals may contain just the header.
- IDs, aliases and references are exact, case-sensitive strings of 1–128 Unicode code points. Preserve leading zeros. Control characters, outer whitespace and leading `=`, `+`, `-` or `@` are rejected. Import identifiers as text in spreadsheet software.
- Use unsigned USD from `0` through `999999999.99`, with up to two decimal places. Calculations use integer cents. Output uses two decimals in award order.
- Limit each file to 4 MiB, each source to 5,000 data rows and the join or candidate to 20,000 rows. The join size is checked before it expands. Exhaustive experiments run only on the built-in sample.
- The browser holds inputs in memory. Reset clears them. Downloaded files remain on your device. Treat the audit as sensitive because it includes aliases, line numbers and approval references. Its monetary values are in cents, including `amount_usd`.

## Check the actual CSV independently

A reviewer can take the three original files and the exported file to another machine. [verify.py](verify.py) uses only Python 3.8+ and its standard library. It rebuilds the expected ledger from those sources, groups the candidate by award ID and reports every difference. It reads no browser state or audit verdict.

```sh
python verify.py examples/awards.csv examples/directory.csv examples/approvals.csv examples/correct.csv
python verify.py examples/awards.csv examples/directory.csv examples/approvals.csv examples/naive.csv
python verify.py examples/awards.csv examples/directory.csv examples/approvals.csv examples/swapped.csv
```

Use `python3` where needed. Substitute the actual downloaded `batch.csv` for the final path. Expect exit **0** for the correct batch, **1** for the naive batch (A01–A04) and **1** for the swapped batch (A05 and A06). Bad input or invalid approvals exit **2**. Supply a header-only approvals file when no approvals are needed.

## Run from a clean checkout

```sh
git clone https://github.com/kanzaler123/False-Balance.git
cd False-Balance
node --test
node build.js
```

Open `index.html` directly for the source version or `False-Balance.html` for the single-file build. Tests use Node.js 20+ and Python on PATH (`python` on Windows, `python3` elsewhere). No package installation is required. The build checks that the three embedded examples agree with the source CSVs and inlines the scripts and styles.

- [csv.js](csv.js) parses bounded physical lines, retains source locations and writes CSV. [core.js](core.js) reconstructs the inner join, applies approved choices, checks serialized batches and computes the experiments. [app.js](app.js) controls the in-memory workspace, evidence views, simulations and downloads.
- The automated suite includes 81 generated directory comparisons against a nested-loop join, malformed inputs, equal awards, repeated winners, conflicting approvals, a 25-million-row expansion blocked before allocation, both complete enumerations and cross-language tests. Python receives the JavaScript output and detects deletion, duplication, a one-cent edit and swapped destinations.
- To check stale state manually, repair the sample and open **Verify CSV**. Replace the directory through **Import CSV** with an invalid file. The previous pass and export controls must disappear. Reload both original sources. The sample approvals must no longer be available.

### Local acceptance

All 19 tests passed with Node.js 24.18.0 and Python 3.12.9 on Windows. An offline Chrome 159 run exercised the standalone file at widths of 320, 375, 390, 768, 1024 and 1366 CSS pixels. It covered the approval and undo path, a real CSV download checked by Python, audit JSON, candidate upload and drop, swap and recovery, all seven simulations, pagination and invalid replacement files. The run recorded no HTTP requests or browser console errors. These were browser viewport checks on a desktop, with synthetic data.

## AI assistance

OpenAI Codex and parallel coding agents helped refine the examples, implement the interface and both verification paths, write the tests and documentation, and run local checks. The application itself uses no AI service.
