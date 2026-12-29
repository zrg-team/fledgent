#!/usr/bin/env python3
"""
Checks Excel files without Excel. Run it with uv, which brings what it needs:

  uv run --no-project --python 3.13 --with openpyxl==3.1.5 --with formulas==1.3.4 python -W ignore book.py ...

  check FILE.xlsx                              errors, numbers inside formulas, odd cells, layout
  values FILE.xlsx                             calculates everything and stores the results in the file
  try FILE.xlsx "Inputs!B3=0.1" --show "Result!B4,Result!B9"      changes inputs, shows what moves
  look FILE.xlsx                               draws all sheets as a page and as a picture
"""

import datetime
import html
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from xml.etree import ElementTree

for stream in (sys.stdout, sys.stderr):
    stream.reconfigure(encoding="utf-8")

NOTES = []
MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
# These mean the same everywhere: hours, months, percent, days.
PLAIN = {"0", "0.01", "0.005", "0.5", "1", "2", "7", "12", "24", "30", "52", "60", "100", "360", "365", "1000"}
SHOWN = 12


def fail(text):
    print("ERROR: " + text, file=sys.stderr)
    raise SystemExit(1)


def note(text):
    if text not in NOTES:
        NOTES.append(text)


def report():
    kinds = {}
    for text in NOTES:
        kinds.setdefault(re.sub(r"'?[^'!:]*'?![A-Z]+\d+|\d+|\".*?\"", "", text)[:40], []).append(text)
    for list_ in kinds.values():
        for text in list_[:SHOWN]:
            print("CHECK: " + text)
        if len(list_) > SHOWN:
            print(f"CHECK: ... and {len(list_) - SHOWN} more of this kind")


try:
    import openpyxl
    from openpyxl.formula import Tokenizer
    from openpyxl.utils import get_column_letter, range_boundaries
except ImportError:
    fail("openpyxl is missing. Start this script with the command at the top of the file.")


def book(name):
    file = Path(name)
    if not file.is_file():
        fail(f"There is no file {name}")
    if file.suffix.lower() not in (".xlsx", ".xlsm"):
        fail("This works with .xlsx files. Save older files (.xls) or .csv as .xlsx first.")
    try:
        return openpyxl.load_workbook(file)
    except Exception as e:
        fail(f"{name} can not be opened: {e}")


def formula_of(cell):
    value = cell.value
    if hasattr(value, "text"):  # a formula for a whole range
        value = value.text
    return value if isinstance(value, str) and value.startswith("=") and len(value) > 1 else None


def key(sheet, cell):
    return sheet.upper(), cell


def calculate(file, changes=None):
    """All values after a calculation, by sheet and cell. Works on a copy with plain names."""
    try:
        import formulas
    except ImportError:
        fail("formulas is missing. Start this script with the command at the top of the file.")
    with tempfile.TemporaryDirectory(prefix="sheet-kit-") as folder:
        copy = Path(folder) / "book.xlsx"
        wb = openpyxl.load_workbook(file)
        for sheet, cell, value in changes or []:
            wb[sheet][cell] = value
        wb.save(copy)
        hidden = sys.stderr
        sys.stderr = open(os.devnull, "w")  # a progress bar
        try:
            result = formulas.ExcelModel().loads(str(copy)).finish().calculate()
        finally:
            sys.stderr.close()
            sys.stderr = hidden
    values = {}
    for name, item in result.items():
        m = re.fullmatch(r"'\[.*?\](.*)'!([A-Z]+\d+)", str(name))
        if not m or not hasattr(item, "value"):
            continue
        value = item.value[0][0]
        if hasattr(value, "item") and not isinstance(value, str):
            value = value.item()
        if type(value).__name__ == "XlError" or str(value).startswith("#"):
            value = str(value)
        elif not isinstance(value, (int, float, bool, str)):
            value = "" if value is None or "empty" in str(value).lower() else str(value)
        values[key(m[1].replace("''", "'"), m[2])] = value
    return values


def shape(formula, row, column):
    """The same formula in another row has the same shape."""

    def part(m):
        if m[1]:
            return m[0]
        c, r = openpyxl.utils.column_index_from_string(m[3]), int(m[5])
        return f"C{c if m[2] else f'[{c - column}]'}R{r if m[4] else f'[{r - row}]'}"

    return re.sub(r"(\"[^\"]*\")|(\$?)\b([A-Z]{1,3})(\$?)(\d+)\b(?!\()", part, formula)


def text_width(value, cell):
    if isinstance(value, bool) or value is None:
        return 5
    if isinstance(value, (int, float)):
        form = cell.number_format or ""
        digits = len(re.search(r"\.(0+)", form)[1]) if re.search(r"\.(0+)", form) else 0
        number = value * 100 if "%" in form else value
        size = len(f"{number:,.{digits}f}") if form != "General" else len(f"{value:.10g}")
        return size + len(re.sub(r'[#0,.;_()\\"%\-@\[\]]|\w+\]', "", form.split(";")[0])[:4]) * ("$" in form or "€" in form or "₫" in form)
    return 0  # text runs over into the next cell


def check(name):
    wb = book(name)
    values = calculate(name)
    formulas_count = inputs = 0
    for ws in wb:
        where = f"'{ws.title}'!" if " " in ws.title else ws.title + "!"
        filled = {c.coordinate: c for row in ws.iter_rows() for c in row if c.value is not None}
        if not filled:
            note(f"The sheet \"{ws.title}\" is empty.")
            continue
        shapes = {}
        for at, cell in filled.items():
            code = formula_of(cell)
            if not code:
                if isinstance(cell.value, (int, float)) and not isinstance(cell.value, bool):
                    inputs += 1
                elif isinstance(cell.value, str) and re.fullmatch(r"\s*[-+]?[\d.,]*\d\s*%?\s*", cell.value):
                    if cell.row > 1:
                        note(f"{where}{at} looks like a number, but is text: \"{cell.value.strip()}\". Nothing adds it up.")
                elif isinstance(cell.value, str) and re.fullmatch(r"\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}", cell.value.strip()):
                    note(f"{where}{at} looks like a date, but is text: \"{cell.value.strip()}\".")
                continue
            formulas_count += 1
            value = values.get(key(ws.title, at))
            if value is None:
                note(f"{where}{at} could not be calculated here. Check it in Excel: {code[:70]}")
            elif isinstance(value, str) and re.match(r"#[A-Z]", value):
                note(f"{where}{at} gives {value}: {code[:70]}")
            tokens = Tokenizer(code).items
            for i, t in enumerate(tokens):
                if t.type == "OPERAND" and t.subtype == "NUMBER" and t.value not in PLAIN:
                    # The arguments of ROUND and similar are settings, not facts.
                    if not re.search(r"\b(ROUND\w*|INDEX|MATCH|[VHX]LOOKUP|OFFSET|LEFT|RIGHT|MID|DATE|CHOOSE|LARGE|SMALL|TEXT)\($", next((x.value for x in reversed(tokens[:i]) if x.subtype == "OPEN"), "")):
                        note(f"{where}{at} has the number {t.value} inside the formula. Give it a cell with a name: {code[:60]}")
                if t.type == "OPERAND" and t.subtype == "RANGE" and "[" in t.value and "]" in t.value and re.search(r"\.xls", t.value):
                    note(f"{where}{at} needs another file: {t.value}")
                if t.type == "OPERAND" and t.subtype == "RANGE" and re.fullmatch(r"\$?[A-Z]{1,3}\$?\d+", t.value):
                    if t.value.replace("$", "") not in filled:
                        note(f"{where}{at} uses the empty cell {t.value.replace('$', '')}: {code[:60]}")
            shapes.setdefault(cell.column, {})[cell.row] = shape(code, cell.row, cell.column)
        for column, rows in shapes.items():
            for row, own in rows.items():
                above, below = rows.get(row - 1), rows.get(row + 1)
                if above and above == below and own != above:
                    note(f"{where}{get_column_letter(column)}{row} has another formula than the cells above and below it.")
        for column in shapes:
            letter = get_column_letter(column)
            typed = [r for r, c in ((c.row, c) for c in filled.values() if c.column == column) if isinstance(ws.cell(r, column).value, (int, float))]
            for r in typed:
                if r - 1 in shapes[column] and r + 1 in shapes[column]:
                    note(f"{where}{letter}{r} is a typed number in the middle of formulas.")
        for at, cell in filled.items():
            value = values.get(key(ws.title, at), cell.value)
            size = ws.column_dimensions[cell.column_letter].width or 8.43
            for group in ws.column_dimensions.values():
                if group.min and group.min <= cell.column <= group.max and group.width:
                    size = group.width
            if isinstance(value, (int, float)) and not isinstance(value, bool) and text_width(value, cell) > size + 0.6:
                note(f"{where}{at} shows #### because column {cell.column_letter} is too narrow.")
            if isinstance(value, float) and cell.number_format == "General" and abs(value - round(value, 2)) > 1e-9:
                note(f"{where}{at} has no number format and shows a long tail of digits.")
        if ws.max_row > 40 and not ws.freeze_panes:
            note(f"The sheet \"{ws.title}\" has {ws.max_row} rows, and its heading scrolls away. Freeze it.")
        if ws.sheet_state != "visible":
            note(f"The sheet \"{ws.title}\" is hidden. Say so, or show it.")
    if not formulas_count:
        note("There is no formula. If something is calculated outside, say where and how.")
    print(f"{name}: {len(wb.sheetnames)} sheets, {formulas_count} formulas, {inputs} typed numbers")
    report()
    if not NOTES:
        print("No problems found. Now use try and look.")


def store(name):
    """Excel keeps the last result next to each formula. Without it a phone shows empty cells."""
    file = Path(name)
    wb = book(name)
    values = calculate(name)
    ElementTree.register_namespace("", MAIN)
    ElementTree.register_namespace("r", RELS)
    with zipfile.ZipFile(file) as old:
        links = {
            r.get("Id"): r.get("Target")
            for r in ElementTree.fromstring(old.read("xl/_rels/workbook.xml.rels"))
        }
        sheets = {}
        for s in ElementTree.fromstring(old.read("xl/workbook.xml")).iter(f"{{{MAIN}}}sheet"):
            target = links[s.get(f"{{{RELS}}}id")].lstrip("/")
            sheets[target if target.startswith("xl/") else "xl/" + target] = s.get("name")
        done = 0
        fresh = file.with_name(file.stem + ".new.xlsx")
        with zipfile.ZipFile(fresh, "w", zipfile.ZIP_DEFLATED) as new:
            for item in old.infolist():
                data = old.read(item.filename)
                if item.filename in sheets:
                    for _, (prefix, uri) in ElementTree.iterparse(__import__("io").BytesIO(data), events=["start-ns"]):
                        ElementTree.register_namespace(prefix, uri)
                    root = ElementTree.fromstring(data)
                    for c in root.iter(f"{{{MAIN}}}c"):
                        if c.find(f"{{{MAIN}}}f") is None:
                            continue
                        value = values.get(key(sheets[item.filename], c.get("r")))
                        if value is None:
                            continue
                        v = c.find(f"{{{MAIN}}}v")
                        if v is None:
                            v = ElementTree.SubElement(c, f"{{{MAIN}}}v")
                        c.attrib.pop("t", None)
                        if isinstance(value, bool):
                            c.set("t", "b")
                            v.text = str(int(value))
                        elif isinstance(value, (int, float)):
                            v.text = repr(value)
                        else:
                            c.set("t", "e" if re.match(r"#[A-Z]", value) else "str")
                            v.text = value
                        done += 1
                    data = ElementTree.tostring(root, encoding="UTF-8", xml_declaration=True)
                new.writestr(item, data)
    openpyxl.load_workbook(fresh)  # proves that it still opens
    os.replace(fresh, file)
    print(f"{name}: {done} results stored. Excel calculates them again when it opens the file.")


def attempt(name, args):
    wb = book(name)
    show, changes = [], []
    rest = list(args)
    if "--show" in rest:
        i = rest.index("--show")
        show = [x.strip() for x in (rest[i + 1] if i + 1 < len(rest) else "").split(",") if x.strip()]
        rest = rest[:i] + rest[i + 2 :]

    def place(text):
        m = re.fullmatch(r"(?:'?([^'!]+)'?!)?\$?([A-Za-z]{1,3})\$?(\d+)", text)
        if not m or (m[1] and m[1] not in wb.sheetnames):
            fail(f"\"{text}\" is no cell of this file. Sheets: {', '.join(wb.sheetnames)}")
        return m[1] or wb.sheetnames[0], m[2].upper() + m[3]

    for change in rest:
        left, sign, right = change.partition("=")
        if not sign:
            fail(f"\"{change}\" is no change. Write it like Inputs!B3=0.1")
        sheet, cell = place(left)
        if formula_of(wb[sheet][cell]):
            fail(f"{left} is a formula. Change an input instead.")
        try:
            value = float(right)
        except ValueError:
            value = right
        changes.append((sheet, cell, value))
    if not changes:
        fail('Name a change, for example "Inputs!B3=0.1".')
    before, after = calculate(name), calculate(name, changes)
    wanted = [place(x) for x in show]
    moved = [k for k in after if before.get(k) != after[k] and (k[0], k[1]) not in [key(s, c) for s, c, _ in changes]]
    for sheet, cell, value in changes:
        print(f"{sheet}!{cell}: {wb[sheet][cell].value} -> {value}")
    print(f"{len(moved)} other cells move.")
    for sheet, cell in wanted or [(next(s for s in wb.sheetnames if s.upper() == k[0]), k[1]) for k in moved[-8:]]:
        k = key(sheet, cell)
        print(f"  {sheet}!{cell}: {before.get(k, wb[sheet][cell].value)} -> {after.get(k, wb[sheet][cell].value)}")
        if wanted and before.get(k) == after.get(k):
            note(f"{sheet}!{cell} does not move. Is it connected to the input?")
    for k in moved:
        if isinstance(after[k], str) and re.match(r"#[A-Z]", after[k]):
            note(f"{k[0]}!{k[1]} gives {after[k]} after this change.")
    report()


def written(value, cell):
    """A number roughly as Excel shows it."""
    form = cell.number_format or "General"
    if isinstance(value, bool):
        return str(value).upper()
    if isinstance(value, (datetime.datetime, datetime.date)):
        return value.strftime("%Y-%m-%d" if "h" not in form else "%Y-%m-%d %H:%M")
    if isinstance(value, (int, float)):
        if cell.is_date:
            return (datetime.datetime(1899, 12, 30) + datetime.timedelta(days=value)).strftime("%Y-%m-%d")
        first = form.split(";")[0]
        digits = re.search(r"\.(0+)", first)
        places = len(digits[1]) if digits else 0
        if form == "General":
            return f"{value:.10g}"
        if "%" in first:
            return f"{value * 100:.{places}f}%"
        sign = next((s for s in ("$", "€", "£", "₫", "¥") if s in first), "")
        number = f"{abs(value):{',' if ',' in first else ''}.{places}f}"
        text = (sign + number) if first.strip().startswith(("$", '"$', "[$$", "£", "¥")) else number + (" " + sign if sign else "")
        return "-" + text if value < 0 else text
    return "" if value is None else str(value)


def colour(c, fallback=None):
    rgb = getattr(c, "rgb", None) if c is not None else None
    if getattr(c, "type", None) == "rgb" and isinstance(rgb, str) and len(rgb) == 8:
        return "#" + rgb[2:]
    return fallback


def browser():
    env = os.environ
    list_ = [env.get("CHROME_PATH")]
    for base in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"):
        if env.get(base):
            list_ += [env[base] + "/Google/Chrome/Application/chrome.exe", env[base] + "/Microsoft/Edge/Application/msedge.exe"]
    list_ += [f"/Applications/{n}.app/Contents/MacOS/{n}" for n in ("Google Chrome", "Microsoft Edge", "Chromium")]
    list_ += [shutil.which(n) for n in ("google-chrome", "google-chrome-stable", "microsoft-edge", "chromium", "chromium-browser")]
    return next((x for x in list_ if x and Path(x).is_file()), None)


def look(name):
    wb = book(name)
    values = calculate(name)
    out = Path(name).with_suffix("").parent / "look"
    out.mkdir(exist_ok=True)
    parts, high = [], 60
    for ws in wb:
        if ws.sheet_state != "visible":
            continue
        rows, columns = min(ws.max_row, 80), min(ws.max_column, 26)
        joined, skipped = {}, set()
        for r in ws.merged_cells.ranges:
            c1, r1, c2, r2 = range_boundaries(str(r))
            joined[(r1, c1)] = (r2 - r1 + 1, c2 - c1 + 1)
            skipped |= {(y, x) for y in range(r1, r2 + 1) for x in range(c1, c2 + 1)} - {(r1, c1)}
        widths = []
        for i in range(1, columns + 1):
            size = 8.43
            for g in ws.column_dimensions.values():
                if g.min and g.min <= i <= g.max and g.width:
                    size = g.width
            widths.append(size * 7 + 5)
        body = ["<tr><th></th>" + "".join(f"<th>{get_column_letter(i)}</th>" for i in range(1, columns + 1)) + "</tr>"]
        for y in range(1, rows + 1):
            line = [f"<th>{y}</th>"]
            for x in range(1, columns + 1):
                if (y, x) in skipped:
                    continue
                cell = ws.cell(y, x)
                value = values.get(key(ws.title, cell.coordinate), cell.value) if formula_of(cell) else cell.value
                style = []
                if cell.fill and cell.fill.fill_type == "solid" and colour(cell.fill.fgColor):
                    style.append(f"background:{colour(cell.fill.fgColor)}")
                if cell.font and colour(cell.font.color):
                    style.append(f"color:{colour(cell.font.color)}")
                if cell.font and cell.font.b:
                    style.append("font-weight:700")
                if cell.font and cell.font.i:
                    style.append("font-style:italic")
                if cell.font and cell.font.sz and cell.font.sz != 11:
                    style.append(f"font-size:{cell.font.sz * 1.333:.0f}px")
                number = isinstance(value, (int, float)) and not isinstance(value, bool)
                side = cell.alignment.horizontal if cell.alignment and cell.alignment.horizontal in ("left", "right", "center") else ("right" if number else "left")
                style.append(f"text-align:{side}")
                if cell.alignment and cell.alignment.wrap_text:
                    style.append("white-space:normal")
                for edge in ("top", "bottom", "left", "right"):
                    if cell.border and getattr(cell.border, edge) and getattr(cell.border, edge).style:
                        style.append(f"border-{edge}:1px solid #333")
                down, across = joined.get((y, x), (1, 1))
                text = written(value, cell)
                if number and text_width(value, cell) > (widths[x - 1] - 5) / 7 + 0.6:
                    text = "####"
                mark = ' class="f"' if formula_of(cell) else ""
                line.append(f'<td{mark} rowspan="{down}" colspan="{across}" style="{";".join(style)}">{html.escape(text)}</td>')
            body.append("<tr>" + "".join(line) + "</tr>")
        more = f"<p>{ws.max_row} rows, {ws.max_column} columns. Not all are shown.</p>" if rows < ws.max_row or columns < ws.max_column else ""
        charts = f"<p>{len(ws._charts)} charts are in the file and not drawn here.</p>" if getattr(ws, "_charts", None) else ""
        cols = '<col style="width:36px">' + "".join(f'<col style="width:{w:.0f}px">' for w in widths)
        parts.append(f'<h2>{html.escape(ws.title)}</h2><table style="width:{36 + sum(widths):.0f}px"><colgroup>{cols}</colgroup>{"".join(body)}</table>{more}{charts}')
        high += 90 + 25 * (rows + 1) + (40 if more or charts else 0)
    page = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{html.escape(Path(name).name)}</title><style>
    body{{margin:28px;background:#eef0ef;color:#111;font:14.6px Calibri,'Segoe UI',system-ui,sans-serif}} h2{{margin:26px 0 8px;font-size:17px}}
    table{{border-collapse:collapse;table-layout:fixed;background:#fff}} td,th{{height:24px;overflow:hidden;padding:0 5px;border:1px solid #dcdfdd;white-space:nowrap}}
    td{{overflow:visible}} th{{background:#e4e8e6;color:#5a625f;font-weight:400;text-align:center}} p{{color:#5a625f}}</style></head><body>{"".join(parts)}</body></html>"""
    target = out / (Path(name).stem + ".html")
    target.write_text(page, encoding="utf-8", newline="\n")
    print(target)
    program = browser()
    if not program:
        note("Chrome or Edge was not found, so there is a page but no picture.")
        return report()
    picture = out / (Path(name).stem + ".png")
    with tempfile.TemporaryDirectory(prefix="sheet-kit-", ignore_cleanup_errors=True) as profile:
        subprocess.run(
            [program, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", f"--user-data-dir={profile}", f"--window-size=1500,{min(high, 6000)}", f"--screenshot={picture.resolve()}", target.resolve().as_uri()],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=60,
        )
    print(picture if picture.is_file() else "The browser made no picture. Open the page instead.")
    report()


def main():
    args = sys.argv[1:]
    commands = {"check": check, "values": store, "look": look}
    if len(args) >= 2 and args[0] in commands:
        commands[args[0]](args[1])
    elif len(args) >= 3 and args[0] == "try":
        attempt(args[1], args[2:])
    else:
        print(__doc__.strip())
        raise SystemExit(1 if args else 0)


if __name__ == "__main__":
    main()
