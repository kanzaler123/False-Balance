# False Balance

**Code Olympics Winter Championship 2026 · Endurance**

Six awards. Six transfers. $500 on both sides. Who got left out?

[**Try it in your browser**](https://kanzaler123.github.io/False-Balance/) · [**Watch 59 seconds**](https://kanzaler123.github.io/False-Balance/walkthrough.mp4) · [**Swap two directory rows**](https://kanzaler123.github.io/False-Balance/?case=order) · [**Open 1,288 grants**](https://kanzaler123.github.io/False-Balance/?case=nea) · [**Download the standalone HTML**](https://github.com/kanzaler123/False-Balance/releases/latest/download/False-Balance.html) · [**Complete ZIP**](https://github.com/kanzaler123/False-Balance/releases/latest/download/False-Balance.zip)

The live page loads static files. Reviews run in your browser. For offline use, save `False-Balance.html` and open it in a modern browser. If your browser shows the source, use **Save link as** or extract the ZIP and double-click `index.html`. The whole demo works offline. No install, account, API key or payment connection.

![The six original awards traced to six transfers. A01 and A04 have no transfer while A02 and A03 each branch into two.](preview.png)

## Try it in a minute

1. Expand **A02**. Lines 2 and 3 in the directory both matched W02. A01 and A04 disappeared entirely. The missing $40 + $90 exactly cancels the extra $55 + $75.
2. Select **Review 4 exceptions**. Inspect the four approval references, then choose **Apply approvals**. Download **Batch CSV** and **Audit JSON**. The originals stay unchanged.
3. Open **Verify CSV**. Drop the downloaded file back in. Click **Swap two destinations** to check a copy with A05 and A06 reversed. Six unique award IDs and $500 still pass the simple checks. Two destination mismatches now block the copy. **Recheck approved CSV** checks the original export text. **View uploaded result** brings back the verdict for the file you supplied.
4. Open **Experiments** and try a different match pattern. The simulation cannot approve or export. Return to the original batch at any time.

**What a pass means.** The batch agrees with the supplied awards, directory and approvals. The tool cannot authenticate approvals, confirm that an alias belongs to a winner, detect a consistently wrong source, or confirm a bank transfer. The award recipients, aliases and injected errors are synthetic. No payments are made.

## Can sorting change who gets paid?

[Open the directory test](https://kanzaler123.github.io/False-Balance/?case=order) and click **Swap lines 2 and 3**. No cell values change. A lookup that takes the first match now sends A02's $55 to `oak-now` instead of `oak-old`. Approval OK-102 selects `oak-now` in both orders. Select W03 and try again. **Verify this copy** checks the whole batch, including W02.

Both policies use the same approvals for missing entries. Only the rule for ambiguous entries changes. Across all 720 orders of the six original directory rows, both preserve six awards and $500.

| Policy | No wrong destinations | One wrong | Two wrong |
| --- | ---: | ---: | ---: |
| First matching directory entry | 180 | 360 | 180 |
| Use the approved alias | 720 | 0 | 0 |

W02 and W03 each have two different aliases. Both approved rows come first in just ½ × ½ of the orders. The four possible batches each occur 180 times. This measures sensitivity to sorting on one synthetic directory. It says nothing about how often real payments fail.

**Try your own directory.** After applying approvals, select **Test row order**. [order.js](order.js) computes the exact fraction of orders that agree with approvals without enumerating permutations. Under a uniform shuffle, different winners' rows have independent relative orders. Multiply the fraction of matching rows with the approved alias for each ambiguous winner. Multiply the number of distinct aliases per winner to count possible batches. A winner with several awards contributes one choice. The amount shown covers awards whose destination could change.

## One command to challenge the result

Run `node judge.js` from the repository root. [judge.js](judge.js) generates each CSV and sends only its contents to a [Python checker](check_experiments.py). Python writes and rereads each file, independently builds the ledger from the source CSVs and reports affected IDs. Both implementations must match the expected result in every case. A mismatch makes the command fail.

| Experiment | Cases | Count and sum pass | Award ledger passes | JS full pass | Python full pass |
| --- | ---: | ---: | ---: | ---: | ---: |
| Zero, one or two directory rows per winner | 729 | 7 | 1 | 1 | 1 |
| Permute six destinations | 720 | 720 | 720 | 1 | 1 |
| Reorder six correct rows | 720 | 720 | 720 | 720 | 720 |

The award ledger checks every award ID exactly once, with the right winner and amount. Full verification adds the destination. All 2,169 verdicts agreed, including one header-only file rejected by both parsers. The other 2,168 cases also agreed on the affected IDs. The three groups share a valid original. These experiments describe this six-award sample only. They do not estimate real error rates.

The same command also runs the **input directory** experiment above. JavaScript and [SQLite](order_probe.py) build both policies for each permutation. The test pairs orders by original source lines and compares all 8,640 destination choices. Reordering an already correct **output file** is the separate control in the last row of the table.

To inspect the actual SQLite outputs, choose a new or empty folder and run

```sh
python order_probe.py --out order-evidence
python verify.py examples/awards.csv examples/directory.csv examples/approvals.csv order-evidence/first.csv
python verify.py examples/awards.csv order-evidence/directory-swapped.csv examples/approvals.csv order-evidence/first-swapped.csv
python verify.py examples/awards.csv examples/directory.csv examples/approvals.csv order-evidence/approved.csv
```

Expect a rejection for A02 (exit 1), then two passes (exit 0). The SQLite script uses the Python verifier's source reader and comparison rules. No database server is needed.

Two optional reproductions gave the same 180 / 360 / 180 split and 720 approved passes. Both run on the supplied example from the repository root. They illustrate the consequences of choosing the first match when several rows qualify. Neither tool is required by the app or its test suite.

- [pandas 2.3.3](tools/order_pandas.py) · `python tools/order_pandas.py` uses `drop_duplicates(keep="first")` and a many-to-one merge. It sends each distinct batch to `verify.py`.
- [Desktop Excel 16.0 on Windows](tools/order_excel.ps1) · `.\tools\order_excel.ps1` in PowerShell runs 8,640 `IFNA` / exact `VLOOKUP` formulas in a temporary workbook. PowerShell compares the aliases with `correct.csv`. It stops if Excel is already running and closes its own workbook without saving.

## Beyond the six-row example

Use the case selector beside the page title. Both additional cases offer **Get source CSVs** for independent review.

- [**Code Olympics**](https://kanzaler123.github.io/False-Balance/?case=cup) uses the [published prize structure](https://codeolympics.com/winter-2026/brief/#prizes) and fictional teams. Five awards total $2,000. Team-C earns a $300 gold and the $800 overall prize. Deduplicating winners would erase a legitimate award.
- [**NEA**](https://kanzaler123.github.io/False-Balance/?case=nea) uses all 1,288 recommended amounts in the [January 2024 discipline report](https://www.arts.gov/sites/default/files/FY24-RoundOne-DisciplineListReport-01.24.24.pdf), totaling $32,223,055. The app discovers an equal-sum pair of pairs, $10,000 + $75,000 and $20,000 + $65,000. It injects missing and duplicate matches using **synthetic IDs, aliases and approvals**. Nothing here shows a real transfer or a recipient error.
- **A real document difference.** In the NEA case, apply approvals, then open **Verify CSV → Compare NEA reports**. The two published amount sequences differ at position 299. Download **Comparison CSV · test only** to reproduce the failure in Python. The approved batch still passes. The January announcement's table gives $60,000 and the [other PDF](https://www.arts.gov/sites/default/files/FY24-RoundOne-DisciplineListReport-updated.pdf) gives $50,000. This comparison uses position within category, with the same synthetic identifiers. [Rebuild both extracts and check the 20 subtotals](NEA.md).
- **Your awards.** Load an awards CSV, then open **Experiments**. The search groups every winner's awards together and matches groups by both count and cents. It checks all single winners, then pairs among the first 400 distinct count/amount combinations. Selecting a result creates an isolated synthetic directory. Finding nothing does not certify a batch. Once a batch is approved, **Pick a pair** lets you swap any two distinct aliases on a copy.

For a larger independent control, `python tools/stress.py` generates 1,000 awards for 640 synthetic winners. The Python CLI must accept both valid orders and identify the affected IDs for each of five injected errors. [Reproduce the seven scenarios](tools/STRESS.md).

## Review another batch

Open **Import CSV** to download examples or load the first two files. Load approvals last if exceptions exist. Replacing either source clears earlier approvals, downloads and review results. Choose **Verify CSV** after resolving the source ledger to check any candidate.

Long lists show 25 records per page. Search within the current view or enter a page number. Filters only change what you see. Approval checks and exports always cover the whole batch. On a rejected file, select a linked award ID to open its source lines. **Back to results** restores your query, page and selected difference. The three result labels distinguish an **Approved preview** in memory, an **Uploaded file** read from your device and a **Test copy**.

| File | Exact headers | Rule |
| --- | --- | --- |
| [awards.csv](examples/awards.csv) | `award_id,winner_id,amount_usd` | Unique award ID. One winner can earn several awards. |
| [directory.csv](examples/directory.csv) | `winner_id,payout_alias` | Accept a single match. Even identical duplicate entries require approval. |
| [approvals.csv](examples/approvals.csv) | `winner_id,approved_alias,reference` | One referenced decision per exceptional winner. A missing entry can be added. Multiple matches require one of the listed aliases. |
| [batch.csv](examples/correct.csv) | `award_id,winner_id,amount_usd,payout_alias` | Exactly one row per original award. Row order is irrelevant to verification. |

- Use UTF-8 with optional BOM, LF or CRLF, and a header containing each expected column once in any order. Quote commas and double embedded quotes. Each record occupies one physical line. No blank rows. Only approvals may contain just the header.
- IDs, aliases and references are exact, case-sensitive strings of 1–128 Unicode code points. Preserve leading zeros. Control characters, outer whitespace, bidirectional controls, initial Unicode default-ignorable characters or braille blanks, and leading `=`, `+`, `-` or `@` are rejected. Import identifiers as text in spreadsheet software.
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
node judge.js
python tools/stress.py
node build.js
```

Open `index.html` directly for the source version or `False-Balance.html` for the single-file build. Tests use Node.js 20+ and Python on PATH (`python` on Windows, `python3` elsewhere). No package installation is required. The build checks that the three embedded examples agree with the source CSVs and inlines the scripts and styles.

- [csv.js](csv.js) parses bounded physical lines, retains source locations and writes CSV. [core.js](core.js) reconstructs the inner join, applies approved choices, checks serialized batches and computes the experiments. [app.js](app.js) controls the in-memory workspace, evidence views, simulations and downloads.
- The automated suite includes 81 generated directory comparisons against a nested-loop join, malformed inputs, equal awards, repeated winners, conflicting approvals, a 25-million-row expansion blocked before allocation, directory orders and exact fractions for 2,500 winners and cross-language tests. Python receives the JavaScript output and detects deletion, duplication, a one-cent edit and swapped destinations.
- To check stale state manually, repair the sample and open **Verify CSV**. Replace the directory through **Import CSV** with an invalid file. The previous pass and export controls must disappear. Reload both original sources. The sample approvals must no longer be available.

### Local acceptance

[Recheck Windows and Linux runs](https://github.com/kanzaler123/False-Balance/actions/workflows/check.yml). All 35 tests passed with Node.js 24.18.0 and Python 3.12.9 on Windows. An offline Chrome 159 run exercised the standalone file at widths of 320, 375, 390, 768, 1024 and 1366 CSS pixels. It covered the approval and undo path, a real CSV download checked by Python, audit JSON, candidate upload and drop, swap and recovery, switching directory orders and winners, all seven simulations, pagination and invalid replacement files. The run recorded no HTTP requests or browser console errors. These were desktop browser viewport checks. Both extra cases also passed when their three original CSVs and actual browser download were checked by Python.

## AI assistance

OpenAI Codex and parallel coding agents helped refine the examples, implement the interface and both verification paths, write the tests and documentation, and run local checks. The separate agy coding assistant produced the seeded stress suite and its notes. The walkthrough uses edited captures of the running app with captions and a pointer. The application itself uses no AI service.
