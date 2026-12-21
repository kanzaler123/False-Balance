"""Recover FY 2024 round-one NEA recommendations from pdftotext -layout output."""

import json
import re
import sys
from pathlib import Path


def extract(text):
    sections = []
    expected = []
    previous = ""
    for number, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        header = re.fullmatch(r"Number of Grants: (\d+)\s+Total Dollar Amount: \$([\d,]+)", line)
        if header:
            sections.append({"category": previous, "amounts": []})
            expected.append((int(header[1]), int(header[2].replace(",", ""))))
        elif "$" in line:
            match = re.match(r"\$([\d,]+)\s", line) or re.search(r"\(\$([\d,]+)\)$", line)
            if not match or not sections:
                raise ValueError(f"Unexpected dollar amount on line {number}")
            sections[-1]["amounts"].append(int(match[1].replace(",", "")))
        elif line.startswith(("\uf0a7", "•")) and sections and sections[-1]["category"].startswith(
            "Literature Fellowships: Creative Writing"
        ):
            # The release specifies $25,000 per fellow. This section lists names only.
            sections[-1]["amounts"].append(25_000)
        if line:
            previous = line

    if len(sections) != 20:
        raise ValueError(f"Expected 20 category headers, found {len(sections)}")
    for section, printed in zip(sections, expected):
        values = section["amounts"]
        calculated = len(values), sum(values)
        if calculated != printed:
            raise ValueError(f"{section['category']} lists {calculated}, header gives {printed}")
    return sections


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python extract_nea.py nea.txt")
    data = extract(Path(sys.argv[1]).read_text(encoding="utf-8"))
    print("[\n" + ",\n".join("  " + json.dumps(item) for item in data) + "\n]")
