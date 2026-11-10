from __future__ import annotations

import json
import re
from collections.abc import Iterable

from bs4 import BeautifulSoup, Tag


EMPTY = {"", "-", "—", "na", "n.a.", "n/a"}


def soup(body: bytes | str) -> BeautifulSoup:
    return BeautifulSoup(body, "html.parser")


def integer(value: str | None) -> int | None:
    if value is None or value.strip().lower() in EMPTY:
        return None
    match = re.search(r"-?\d[\d,]*", value)
    return int(match.group().replace(",", "")) if match else None


def number(value: str | None) -> float | None:
    if value is None or value.strip().lower() in EMPTY:
        return None
    match = re.search(r"-?\d+(?:\.\d+)?", value)
    return float(match.group()) if match else None


def cell_lines(cell: Tag) -> list[str]:
    for br in cell.select("br"):
        br.replace_with("\n")
    return [part.strip() for part in cell.get_text("", strip=True).splitlines() if part.strip()]


def table_rows(table: Tag) -> Iterable[list[str]]:
    for row in table.select("tr"):
        yield [cell.get_text(" ", strip=True) for cell in row.select("th,td")]


def next_data(page: BeautifulSoup) -> dict:
    node = page.select_one("#__NEXT_DATA__")
    if node is None or not node.string:
        raise ValueError("page does not contain __NEXT_DATA__")
    return json.loads(node.string)["props"]["pageProps"]

