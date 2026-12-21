"""Compare two SQLite payout policies over every ordering of the example directory."""

import argparse
import csv
import itertools
import json
import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path

from verify import COLUMNS, differences, expected_ledger, read_table, usd


FIRST = """
SELECT a.line, a.award_id, a.winner_id, a.amount_usd,
       COALESCE((SELECT payout_alias FROM directory d
                 WHERE d.winner_id = a.winner_id ORDER BY d.line ASC LIMIT 1),
                p.approved_alias) AS payout_alias
FROM awards a LEFT JOIN approvals p USING (winner_id)
ORDER BY a.line
"""

APPROVED = """
SELECT a.line, a.award_id, a.winner_id, a.amount_usd,
       COALESCE(p.approved_alias,
                (SELECT MIN(payout_alias) FROM directory d
                 WHERE d.winner_id = a.winner_id
                 GROUP BY d.winner_id HAVING COUNT(*) = 1)) AS payout_alias
FROM awards a LEFT JOIN approvals p USING (winner_id)
ORDER BY a.line
"""


def query(db, order):
    db.execute("DELETE FROM directory")
    db.executemany("INSERT INTO directory VALUES (?, ?, ?)",
                   ((n, r["winner_id"], r["payout_alias"]) for n, r in enumerate(order, 2)))
    return ([dict(row) for row in db.execute(FIRST)], [dict(row) for row in db.execute(APPROVED)])


def save(folder, filename, kind, rows):
    with (folder / filename).open("x", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, COLUMNS[kind], extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            if kind == "batch":
                row = dict(row, amount_usd=usd(row["amount_usd"])[1:])
            writer.writerow(row)


def probe(db, out, cases):
    examples = Path(__file__).parent / "examples"
    awards, directory, approvals = (
        read_table(kind, examples / f"{kind}.csv") for kind in ("awards", "directory", "approvals")
    )
    ledger = expected_ledger(awards, directory, approvals)
    if len(directory) != 6 or len(awards) != 6:
        raise ValueError("This experiment requires the six-row example files.")

    db.row_factory = sqlite3.Row
    db.executescript("""
        CREATE TABLE awards (line INTEGER PRIMARY KEY, award_id TEXT, winner_id TEXT, amount_usd INTEGER);
        CREATE TABLE directory (line INTEGER PRIMARY KEY, winner_id TEXT, payout_alias TEXT);
        CREATE TABLE approvals (winner_id TEXT PRIMARY KEY, approved_alias TEXT);
    """)
    db.executemany("INSERT INTO awards VALUES (:line, :award_id, :winner_id, :amount_usd)", awards)
    db.executemany("INSERT INTO approvals VALUES (:winner_id, :approved_alias)", approvals)

    total = sum(a["amount_usd"] for a in awards)
    wrong = Counter()
    outputs = set()
    approved_passed = totals_passed = 0
    for order in itertools.permutations(directory):
        first, approved = query(db, order)
        totals_passed += all(len(batch) == len(awards) and sum(r["amount_usd"] for r in batch) == total
                             for batch in (first, approved))
        # Both queries preserve the award columns and order. Only the alias can differ.
        outputs.add(tuple(r["payout_alias"] for r in first))
        if cases is not None:
            key = ",".join(str(row["line"]) for row in order)
            cases[key] = [[row["payout_alias"] for row in batch] for batch in (first, approved)]
        wrong[len(list(differences(ledger, first)))] += 1
        approved_passed += not any(differences(ledger, approved))

    original, approved = query(db, directory)
    swapped = directory.copy()
    for i, j in itertools.combinations(range(len(directory)), 2):
        a, b = swapped[i], swapped[j]
        if a["winner_id"] == b["winner_id"] and a["payout_alias"] != b["payout_alias"]:
            swapped[i], swapped[j] = swapped[j], swapped[i]
            break
    revised, _ = query(db, swapped)
    for before, after, expected in zip(original, revised, approved):
        if before["payout_alias"] != after["payout_alias"]:
            witness = {
                "award_id": before["award_id"], "winner_id": before["winner_id"],
                "directory_lines": [i + 2, j + 2], "first": before["payout_alias"],
                "first_swapped": after["payout_alias"], "approved": expected["payout_alias"],
            }
            break
    else:
        raise ValueError("No change of destination in the supplied example.")

    if out is not None:
        out.mkdir(exist_ok=True)
        if any(out.iterdir()):
            raise ValueError("Choose an empty output directory.")
        save(out, "first.csv", "batch", original)
        save(out, "first-swapped.csv", "batch", revised)
        save(out, "directory-swapped.csv", "directory", swapped)
        save(out, "approved.csv", "batch", approved)

    orders = sum(wrong.values())
    return {
        "orders": orders, "rows": len(awards), "total_cents": total, "totals_passed": totals_passed,
        "distinct_outputs": len(outputs), "first_passed": wrong[0], "first_failed": orders - wrong[0],
        "wrong_histogram": dict(sorted(wrong.items())), "approved_passed": approved_passed, "witness": witness,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true", help="Print the results as JSON")
    parser.add_argument("--out", type=Path, help="Write four comparison CSVs to a new or empty directory")
    args = parser.parse_args()
    cases = {} if args.json else None
    try:
        with closing(sqlite3.connect(":memory:")) as db:
            result = probe(db, args.out, cases)
    except (ValueError, OSError, sqlite3.Error) as exc:
        parser.error(str(exc))
    if args.json:
        print(json.dumps(dict(result, cases=cases)))
    else:
        n = result["orders"]
        w = result["witness"]
        print(f"SQLite | {n} directory orders | {result['rows']} awards | {usd(result['total_cents'])}")
        print(f"Rows and total preserved by both policies in {result['totals_passed']}/{n} orders")
        print(f"First match | {result['distinct_outputs']} outputs | {result['first_passed']} pass | "
              f"{result['first_failed']} fail")
        for errors, count in result["wrong_histogram"].items():
            print(f"  {errors} wrong | {count} orders")
        print(f"Approval policy | {result['approved_passed']}/{n} pass")
        a, b = w["directory_lines"]
        print(f"Swap directory lines {a} and {b} | {w['award_id']} ({w['winner_id']}) | "
              f"first match {w['first']} -> {w['first_swapped']} | approved {w['approved']}")
    if result["approved_passed"] != result["orders"] or result["totals_passed"] != result["orders"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
