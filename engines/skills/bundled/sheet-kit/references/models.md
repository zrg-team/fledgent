# How a good workbook is built

## Sheets

| Sheet | What is on it |
| --- | --- |
| `Result` | The two or three numbers that matter, one chart, one sentence what they mean. Opens first. |
| `Inputs` | Every number that a person may change: name, value, unit, where it comes from. |
| `Plan` | The calculation. One row for each month, order or person. No typed number in it. |
| `Checks` | Sums that have to match, each with `OK` or `LOOK`. |

A small file needs only one sheet, with the inputs at the top. A list, such as invoices, needs a sheet
for the entries and one for the sums.

## Rules

- **One fact, one cell.** A number that is used twice is written once and referred to.
- **One row, one formula.** The same formula runs down the whole column. `$` holds what must stay.
- **No numbers inside formulas.** `=B4*1.19` is wrong next year. `=B4*(1+Inputs!$B$6)` is not.
- Units stand in the heading or in the number format, never behind the number as text.
- Dates are real dates, with a format such as `yyyy-mm-dd`.
- Protect against empty input: `=IF(B4=0,0,B5/B4)`, not `IFERROR` around everything.
- A total has a second way to check it: the sum of the rows and the sum of the columns.

## Look

- Inputs: blue text on a light blue ground. Formulas: black. This is a habit in finance, so people know
  where they may type. Say it in one line on the sheet.
- One strong colour for headings. Lines only where a block ends. No coloured stripes.
- Numbers to the right with the same number of decimals in a column. `#,##0` for large ones, because
  nobody reads cents in a year plan.
- Column width by the longest number, heading frozen (`ws.freeze_panes = "B2"`), grid off on `Result`.
- For printing: landscape, one page wide, heading on every page.

## Pieces for openpyxl

```python
from openpyxl import Workbook
from openpyxl.chart import LineChart, Reference
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation

ink, blue = Font(name="Calibri", size=11), Font(name="Calibri", size=11, color="1F4FD8")
ground = PatternFill("solid", fgColor="EAF1FF")

wb.defined_names["Growth"] = DefinedName("Growth", attr_text="Inputs!$B$5")   # =B3*(1+Growth)

choice = DataValidation(type="list", formula1='"Open,Paid,Late"', allow_blank=True)
ws.add_data_validation(choice); choice.add("E2:E200")

ws.conditional_formatting.add("E2:E200", FormulaRule(formula=['$E2="Late"'], fill=PatternFill("solid", bgColor="FBD9D3")))

ws.sheet_view.showGridLines = False
ws.freeze_panes = "B2"
ws.page_setup.orientation, ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = "landscape", 1, 0
ws.sheet_properties.pageSetUpPr.fitToPage = True

chart = LineChart(); chart.title, chart.height, chart.width = "Money in the bank", 8, 18
chart.add_data(Reference(plan, min_col=6, min_row=1, max_row=13), titles_from_data=True)
chart.set_categories(Reference(plan, min_col=1, min_row=2, max_row=13))
chart.legend = None; result.add_chart(chart, "A8")
```

`pageSetUpPr` can be empty: set `ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)`
from `openpyxl.worksheet.properties` in that case.

## Reading a pile of documents into a table

Receipts, invoices or forms in a folder become one row each.

- Read each document yourself, one after the other. The file name and the page go into the row.
- A field that you can not read stays empty and gets a note. Never fill it with what is likely.
- Check each row by calculation: net plus tax is total, the date is possible, the number is not there
  twice. Rows that fail go to a sheet `To check` with the reason.
- The documents stay as they are. Rename copies only, and only when the user asked for it.
- Tell the user that the contents go to the provider of the agent, as with everything it reads.
