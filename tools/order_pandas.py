"""Run from the repository root with pandas installed."""

import subprocess
import sys
from collections import Counter
from itertools import permutations
from pathlib import Path
from tempfile import TemporaryDirectory

import pandas as pd


def sample(name):
    return pd.read_csv(f"examples/{name}.csv", dtype=str, keep_default_na=False)


awards = sample("awards")
directory = sample("directory")
approved = sample("approvals").set_index("winner_id").approved_alias
correct = sample("correct")
first_match, approval_first = Counter(), Counter()
for order in permutations(directory.index):
    first = directory.iloc[list(order)].drop_duplicates("winner_id", keep="first")
    batch = awards.merge(first, on="winner_id", how="left", validate="many_to_one")
    choices = batch.winner_id.map(approved)
    batch["payout_alias"] = batch.payout_alias.fillna(choices)
    first_match[tuple(batch.payout_alias)] += 1
    batch["payout_alias"] = choices.fillna(batch.payout_alias)
    assert batch.equals(correct)
    approval_first[tuple(batch.payout_alias)] += 1

print(f"pandas {pd.__version__} | {sum(first_match.values())} directory orders")
print("W02       W03       Orders  Wrong destinations")
errors = Counter()
with TemporaryDirectory() as folder:
    path = Path(folder) / "batch.csv"
    for aliases, count in sorted(first_match.items()):
        batch = awards.assign(payout_alias=aliases)
        batch.to_csv(path, index=False)
        result = subprocess.run([sys.executable, "verify.py", "examples/awards.csv",
                                 "examples/directory.csv", "examples/approvals.csv", path],
                                capture_output=True, text=True)
        wrong = (batch.payout_alias != correct.payout_alias).sum()
        assert result.returncode == int(wrong > 0), result.stderr or result.stdout
        assert result.stdout.count("payout_alias expected") == wrong, result.stdout
        errors[wrong] += count
        print(f"{aliases[1]:10}{aliases[2]:10}{count:6}  {wrong:18}")

assert errors == {0: 180, 1: 360, 2: 180}
assert approval_first == {tuple(correct.payout_alias): 720}
print("First match | orders with 0, 1, 2 wrong:", errors[0], errors[1], errors[2])
print("Approval first | orders matching correct.csv:", sum(approval_first.values()))
