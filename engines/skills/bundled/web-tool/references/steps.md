# The steps in steps.txt

One step on each line. Text stands in quotation marks. Lines with `#` in front are notes. Things are
found by the name that a person would use: the text on a button, the label of a field.

| Step | What happens |
| --- | --- |
| `click "Add"` | A real click in the middle. Fails when something covers it or it is turned off. |
| `type "Amount" = "12,50"` | Clears the field and types into it. |
| `choose "Unit" = "kg"` | Takes an entry of a list, or sets a date, time, colour or slider. |
| `press Enter` | A key: `Tab`, `Escape`, `ArrowDown`, `Space`, `Ctrl+z`, `a`. |
| `see "12.50"` | Waits up to three seconds until this text is on the page. |
| `not "Error"` | This text must not be on the page. |
| `value "Total" = "25"` | The content of a field. |
| `reload` | Opens the page again. Data must still be there. |
| `clear` | Like a new user: nothing is stored. |
| `saved "Milk"` | A file was saved, and this text is in it. |
| `open` | Gives that file back to the page, through its file field. |
| `phone`, `desktop` | The size of the screen from here on. |
| `dark`, `light` | The colours that the computer asks for. |
| `picture "Three people"` | A picture for `look`, with this name. |
| `wait 500` | Milliseconds, for an animation. Up to 10000. |

`see` and `not` read the whole page, and the open dialog first. Capital letters do not matter.

## Which steps are worth it

1. The shortest way to a result, as a new user goes it.
2. Your three worked examples, with the exact result.
3. Wrong input: empty, zero, minus, far too much, a letter in a number, a very long name.
4. Take something back, delete the last entry, start over.
5. `reload`, then save, `clear`, `open`: nothing is lost.
6. The same main path after `phone`.

```
# 100.00 for three people: one of them pays the extra cent.
type "Amount" = "100"
click "Add Ana"
click "Add Ben"
click "Add Chi"
see "33.34"
see "33.33"
picture "Three people"
```

A step that fails is mostly right. Repair the page first, and change the step only when it asks for
the wrong thing.
