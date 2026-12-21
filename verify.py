"""Recompute the approved prize ledger from source CSV files, then check a batch."""

import csv
import io
import re
import sys
from collections import defaultdict


COLUMNS = {
    "awards": ("award_id", "winner_id", "amount_usd"),
    "directory": ("winner_id", "payout_alias"),
    "approvals": ("winner_id", "approved_alias", "reference"),
    "batch": ("award_id", "winner_id", "amount_usd", "payout_alias"),
}
MAX_BYTES = 4 * 1024 * 1024
MAX_BATCH = 20_000
INVISIBLE_PREFIX = re.compile(
    r"[\u00ad\u034f\u061c\u115f-\u1160\u17b4-\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e"
    r"\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufff8"
    r"\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0000-\U000e0fff]"
)
BIDI_CONTROL = re.compile(r"[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]")
csv.field_size_limit(MAX_BYTES)


def cents(text):
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]{1,2})?", text):
        raise ValueError("expected a nonnegative USD amount with up to two decimal places")
    whole, _, fraction = text.partition(".")
    whole = whole.lstrip("0") or "0"
    if len(whole) > 9:
        raise ValueError("amount exceeds $999999999.99")
    return int(whole) * 100 + int(fraction.ljust(2, "0"))


def usd(amount):
    return f"${amount // 100}.{amount % 100:02d}"


def fields(line):
    if "\r" in line:
        raise ValueError("expected LF or CRLF between rows")
    cells = next(csv.reader([line], strict=True))
    # Python's strict reader still accepts stray quotes in unquoted fields.
    start = 0
    for cell in cells:
        if line.startswith('"', start):
            start += 2 + cell.count('"')
        elif '"' in cell:
            raise ValueError("unexpected quote in an unquoted field")
        start += len(cell) + 1
    return cells


def read_table(kind, path):
    with open(path, "rb") as stream:
        data = stream.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError(f"{kind}: file exceeds 4 MiB")
    try:
        text = data.decode("utf-8-sig").replace("\r\n", "\n")
    except UnicodeDecodeError as exc:
        raise ValueError(f"{kind}: invalid UTF-8 at byte {exc.start + 1}") from exc

    limit = MAX_BATCH if kind == "batch" else 5_000
    rows = []
    header = None
    for number, line in enumerate(io.StringIO(text), 1):
        try:
            cells = fields(line.rstrip("\n"))
            if number == 1:
                if sorted(cells) != sorted(COLUMNS[kind]):
                    raise ValueError("expected columns " + ", ".join(COLUMNS[kind]))
                header = cells
                continue
            if len(rows) >= limit:
                raise ValueError(f"exceeds {limit} data rows")
            if len(cells) != len(header):
                raise ValueError(f"expected {len(header)} fields, got {len(cells)}")
            row = dict(zip(header, cells))
            for key, value in row.items():
                if key == "amount_usd":
                    row[key] = cents(value)
                elif not value or len(value) > 128:
                    raise ValueError(f"{key} must contain 1 to 128 characters")
                elif INVISIBLE_PREFIX.match(value):
                    raise ValueError(f"{key} must start with a visible character")
                elif BIDI_CONTROL.search(value):
                    raise ValueError(f"{key} contains a bidirectional control character")
                elif (value[0] in "=+-@" or value[-1] == "\ufeff"
                      or value.strip() != value or re.search(r"[\x00-\x1f\x7f-\x9f]", value)):
                    raise ValueError(f"{key} has a control character, edge whitespace or formula prefix")
            row["line"] = number
            rows.append(row)
        except (ValueError, csv.Error) as exc:
            raise ValueError(f"{kind} line {number}: {exc}") from exc
    if not header or (not rows and kind != "approvals"):
        raise ValueError(f"{kind}: missing header or data")
    return rows


def expected_ledger(awards, directory, approvals):
    aliases = defaultdict(list)
    for entry in directory:
        aliases[entry["winner_id"]].append(entry["payout_alias"])
    if sum(len(aliases[a["winner_id"]]) for a in awards) > MAX_BATCH:
        raise ValueError(f"join exceeds {MAX_BATCH} rows")

    winners = {a["winner_id"] for a in awards}
    approved = {}
    for approval in approvals:
        winner = approval["winner_id"]
        alias = approval["approved_alias"]
        options = aliases[winner]
        where = f"approvals line {approval['line']} ({winner})"
        if winner not in winners or len(options) == 1:
            raise ValueError(f"{where}: no exception to approve")
        if winner in approved:
            raise ValueError(f"{where}: duplicate approval")
        if options and alias not in options:
            raise ValueError(f"{where}: alias is not a directory candidate")
        approved[winner] = alias

    ledger = {}
    for award in awards:
        key = award["award_id"]
        winner = award["winner_id"]
        where = f"awards line {award['line']} ({key})"
        if key in ledger:
            raise ValueError(f"{where}: duplicate award ID")
        options = aliases[winner]
        if len(options) == 1:
            alias = options[0]
        elif winner in approved:
            alias = approved[winner]
        else:
            raise ValueError(f"{where}: {winner} has {len(options)} directory matches and no approval")
        ledger[key] = {**award, "payout_alias": alias}
    return ledger


def differences(ledger, batch):
    grouped = defaultdict(list)
    for row in batch:
        grouped[row["award_id"]].append(row)
    for key in ledger:
        if key not in grouped:
            yield f"{key}: missing"
    for key, rows in grouped.items():
        if len(rows) > 1:
            lines = ", ".join(str(row["line"]) for row in rows)
            yield f"{key}: duplicate on batch lines {lines}"
        if key not in ledger:
            yield f"{key}: unknown award on batch line {rows[0]['line']}"
            continue
        for row in rows:
            for column in ("winner_id", "amount_usd", "payout_alias"):
                expected, actual = ledger[key][column], row[column]
                if expected == actual:
                    continue
                if column == "amount_usd":
                    expected, actual = usd(expected), usd(actual)
                yield f"{key} line {row['line']}: {column} expected {expected!r}, got {actual!r}"


def main(paths):
    if len(paths) != 4:
        print("Usage: python verify.py awards.csv directory.csv approvals.csv batch.csv", file=sys.stderr)
        return 2
    try:
        awards, directory, approvals, batch = (
            read_table(kind, path) for kind, path in zip(COLUMNS, paths)
        )
        ledger = expected_ledger(awards, directory, approvals)
    except (OSError, ValueError) as exc:
        print(f"INPUT ERROR: {exc}", file=sys.stderr)
        return 2

    issues = list(differences(ledger, batch))
    status = "FAIL" if issues else "PASS"
    total = usd(sum(row["amount_usd"] for row in batch))
    print(f"{status} | {len(batch)} rows | {total} | {len(issues)} difference{'' if len(issues) == 1 else 's'}")
    for issue in issues:
        print(issue)
    return 1 if issues else 0


if __name__ == "__main__":
    sys.stdout.reconfigure(errors="backslashreplace")
    sys.exit(main(sys.argv[1:]))
