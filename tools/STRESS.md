# Batch Fault-Injection Stress Experiment (`tools/stress.py`)

**Project:** False Balance — Code Olympics Winter 2026 · Endurance
**Data Notice:** **100% synthetic data.** Every award ID, winner ID, USD amount, payout alias, and approval reference is generated deterministically in memory from a fixed pseudo-random seed using only the Python 3 standard library. No real user, winner, or banking data is read or written, and no payments are executed.

---

## 1. Commands

Run from the repository root (`False-Balance/`):

```sh
python tools/stress.py
```

Use `python3` instead of `python` on platforms where Python 3 is installed under `python3`.

Optional deterministic overrides:

```sh
python tools/stress.py --seed 202602
python tools/stress.py --seed 42
python tools/stress.py --awards 1000
```

### Exit Code Contract

- `0`: Synthetic dataset invariants passed and every `verify.py` subprocess scenario returned its expected exit code and reported every affected `award_id` as a standalone identifier.
- `1`: Any dataset invariant failed, any `verify.py` exit code differed from expectation, an unexpected `INPUT ERROR` occurred, or any affected `award_id` was missing from `verify.py` output.
- `2`: `verify.py` is not yet present at `<repo_root>/verify.py` (generation and self-checks still run first and report dataset metrics before exiting non-zero).

All temporary CSV files are created inside `tempfile.TemporaryDirectory()` outside the repository working tree and cleaned up automatically after execution.

---

## 2. Synthetic Dataset & Ground-Truth Architecture

`tools/stress.py` avoids circular validation by deriving both the source tables and the expected payout batch from an **independently generated ground-truth winner-to-alias mapping** (`ground_truth_alias`), without importing `verify.py`:

1. **Ground-truth winner mapping (`640` unique winners):**
   Each synthetic `winner_id` is assigned an authoritative `payout_alias` first.
2. **Synthetic awards (`1,000` rows, `$735,192.57` total under default seed `202602`):**
   - **Same winner, multiple awards:** `240` winners earn `2` to `5` awards each (`160×2 + 50×3 + 20×4 + 10×5 = 600` awards), while `400` winners earn `1` award each. Multi-award winners are stratified across normal, missing-directory, and duplicate-directory categories.
   - **Same amount, different awards:** `450` awards draw from `20` shared USD tiers (`$0.05` to `$1,000.00`), ensuring equal-amount distinct awards across different winners alongside `550` random cent values (`$0.05` to `$2,500.00`).
   - **Leading zeros:** Covers `123` leading-zero `award_id`s (including numeric collision pairs such as `000009` vs `009` and `000042` vs `042`), `78` leading-zero `winner_id`s (including `000007` vs `007`), `106` leading-zero `payout_alias`es (including `00051200` vs `051200`), leading-zero approval references (`002026-APR-0001`..`002026-APR-0180`), and `83` zero-padded whole-dollar `amount_usd` strings in `awards.csv` (e.g., `0025.00`).
3. **Directory with missing and duplicate matches (`677` rows, `1,029` raw inner-join rows):**
   - `460` winners appear exactly once (`single`).
   - `90` winners have `0` rows in `directory.csv` (`missing`).
   - `90` winners have `2` or `3` rows in `directory.csv` (`duplicate`: `75` with shuffled distinct candidate aliases containing the ground-truth alias, plus `15` with identical duplicate rows).
4. **Approvals (`180` rows) and expected batch (`1,000` rows):**
   - `expected_batch` is built directly from `(awards, ground_truth_alias)`.
   - `approvals.csv` contains **exactly one row per exceptional winner** (`90 + 90 = 180` winners, even when an exceptional winner holds up to `5` awards). For every duplicate-directory winner, `approved_alias` is guaranteed to be one of that winner's candidate aliases in `directory.csv`.

### Exact CSV Headers

| File | Header | Rows (seed `202602`) |
| --- | --- | ---: |
| `awards.csv` | `award_id,winner_id,amount_usd` | 1,000 |
| `directory.csv` | `winner_id,payout_alias` | 677 |
| `approvals.csv` | `winner_id,approved_alias,reference` | 180 |
| `batch.csv` | `award_id,winner_id,amount_usd,payout_alias` | 999–1,001 |

---

## 3. Actual Measured Results

Measured from the repository root on Windows (`win32`) with **Python 3.12.9** and default seed `202602` via:

```sh
python verify.py <temp>/awards.csv <temp>/directory.csv <temp>/approvals.csv <temp>/batch.csv
```

| Scenario | Batch Rows | Batch Total Reported | Expected Exit | Actual Exit | Affected `award_id`(s) Verified | `verify.py` Diagnostic Output |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| `valid_ordered` | 1,000 | `$735192.57` | `0` | `0` | *(none)* | `PASS \| 1000 rows \| $735192.57 \| 0 differences` |
| `valid_shuffled` | 1,000 | `$735192.57` | `0` | `0` | *(none)* | `PASS \| 1000 rows \| $735192.57 \| 0 differences` |
| `delete_row` | 999 | `$734992.57` | `1` | `1` | `009` | `009: missing` (`000009` stayed distinct and intact) |
| `duplicate_row` | 1,001 | `$735518.09` | `1` | `1` | `A00634` | `A00634: duplicate on batch lines 392, 892` |
| `one_cent_edit` | 1,000 | `$735192.58` | `1` | `1` | `A00443` | `A00443 line 61: amount_usd expected '$0.05', got '$0.06'` |
| `swap_payout_aliases` | 1,000 | `$735192.57` | `1` | `1` | `A00864`, `A00965` | `A00864 line 29` & `A00965 line 591` `payout_alias` mismatch (row count and `$735192.57` total unchanged) |
| `replace_winner` | 1,000 | `$735192.57` | `1` | `1` | `A00352` | `A00352 line 743: winner_id expected 'W00180', got 'W00429'` (row count and `$735192.57` total unchanged) |

### Verbatim Console Output (`python tools/stress.py`)

```text
False Balance - Synthetic Batch Fault-Injection Stress Experiment
==================================================================
Data Notice        : 100% synthetic test data (no real user or payout records)
Python Runtime     : 3.12.9 (win32)
PRNG Seed          : 202602
Awards Generated   : 1000 rows ($735192.57 total)
Unique Winners     : 640 (240 multi-award winners across 600 awards)
Equal-Amount Cases : 450 awards share amounts (20 cross-winner shared tiers)
Leading-Zero Cases : 123 award_ids, 78 winner_ids, 106 aliases, 83 zero-padded award amounts
Directory Profile  : 677 rows | single=460, missing=90, duplicate=90 (raw join=1029 rows)
Approvals Profile  : 180 rows (1-to-1 with 180 exceptional winners)
------------------------------------------------------------------
[PASS] valid_ordered        | exit=0 (expected 0) | rows=1000 | affected=(none)
       verify.py -> PASS | 1000 rows | $735192.57 | 0 differences
[PASS] valid_shuffled       | exit=0 (expected 0) | rows=1000 | affected=(none)
       verify.py -> PASS | 1000 rows | $735192.57 | 0 differences
[PASS] delete_row           | exit=1 (expected 1) | rows=999  | affected=009
       verify.py -> FAIL | 999 rows | $734992.57 | 1 differences
                    009: missing
[PASS] duplicate_row        | exit=1 (expected 1) | rows=1001 | affected=A00634
       verify.py -> FAIL | 1001 rows | $735518.09 | 1 differences
                    A00634: duplicate on batch lines 392, 892
[PASS] one_cent_edit        | exit=1 (expected 1) | rows=1000 | affected=A00443
       verify.py -> FAIL | 1000 rows | $735192.58 | 1 differences
                    A00443 line 61: amount_usd expected '$0.05', got '$0.06'
[PASS] swap_payout_aliases  | exit=1 (expected 1) | rows=1000 | affected=A00864, A00965
       verify.py -> FAIL | 1000 rows | $735192.57 | 2 differences
                    A00864 line 29: payout_alias expected 'payout_00300', got 'acct_00310'
                    A00965 line 591: payout_alias expected 'acct_00310', got 'payout_00300'
[PASS] replace_winner       | exit=1 (expected 1) | rows=1000 | affected=A00352
       verify.py -> FAIL | 1000 rows | $735192.57 | 1 differences
                    A00352 line 743: winner_id expected 'W00180', got 'W00429'
------------------------------------------------------------------
OVERALL: PASS (7/7 scenarios verified)
```

Repeated runs with default seed `202602` produced byte-identical output and exit code `0`. Additional deterministic seeds (`--seed 1`, `--seed 42`, `--seed 999999`) also passed `7/7` scenarios with exit code `0`.

---

## 4. Limitations

1. **Synthetic data only:** The dataset models structural reconciliation edge cases on fabricated identifiers and amounts; it provides no estimate of real-world payout defect rates.
2. **Unauthenticated upstream sources:** Passing verification proves only that `batch.csv` agrees with the supplied `awards.csv`, `directory.csv`, and `approvals.csv`. Neither `verify.py` nor `tools/stress.py` can authenticate approval references, prove real-world ownership of a payout alias, detect an upstream source table that is already consistently wrong, or confirm external bank settlement.
3. **CLI verifier scope only:** `tools/stress.py` exercises `verify.py` over serialized CSV files via `subprocess`. It does not test browser UI workflows, DOM state resets, or JavaScript rendering in `index.html` / `False-Balance.html`.
4. **Bounded scale and semantic fault focus:** The default run tests `1,000` awards within `verify.py`'s operational bounds (`4 MiB` per file, `5,000` rows per source file, `20,000` join/batch rows) and targets semantic batch discrepancies (exit code `1`), rather than malformed CSV syntax or input-schema rejections (exit code `2`).
