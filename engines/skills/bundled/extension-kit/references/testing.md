# Trying an extension

`test/steps.txt` has one step on each line. Text stands in quotation marks. Lines with `#` in front are
notes. Things are found by the name that a person would use: the text on a button, the label of a field.

| Step | What happens |
| --- | --- |
| `page "https://news.example/a" = "a.html"` | Opens this address. `test/a.html` answers instead of the internet. |
| `page "https://example.com/"` | Opens the real website. |
| `popup`, `options`, `panel`, `newtab` | Opens this part of the extension. The page stays the one in front. |
| `back` | Goes on in the page. |
| `reload` | Loads what is open again. |
| `clear` | Like a new user: nothing is stored. |
| `click "Save"` | A real click. Fails when something covers it or it is turned off. |
| `type "Amount" = "12"` | Clears the field and types into it. |
| `choose "Unit" = "kg"` | Takes an entry of a list, or sets a date, time, colour or slider. |
| `press Enter` | A key: `Tab`, `Escape`, `ArrowDown`, `Space`, `Ctrl+z`, `a`. |
| `see "12"`, `not "Error"` | The text is there within three seconds, or is not there. |
| `value "Total" = "25"` | The content of a field. |
| `phone`, `desktop`, `dark`, `light` | The size and the colours from here on. |
| `picture "Over an article"` | A picture for `look`, with this name. |
| `wait 500` | Milliseconds, for an animation. Up to 10000. |

`see`, `click` and `not` reach into parts that are added with an open shadow root.

## The page that stands in

Save only what matters: the few elements that the extension looks for, with the same tags, roles and
attributes as the website has. No personal data. For a page that changes by itself, add a short script
that puts a new element in after 300 milliseconds.

## Which steps are worth it

1. The website, then what is different now.
2. The popup over the website, with the exact result.
3. A page where the thing is not there: the website is as before, and the popup says why.
4. A change of a setting, `reload`, and it is still there.
5. Text on the page such as `<b>bold</b>`: it is shown as text.

## What can not be tried here

The real click on the icon and shortcuts of the browser: the script opens the popup by its address and
gives a copy of the extension the right that the click would give. Entries of the right mouse button,
notifications, other installed extensions and websites behind a login. Say so when you hand over.
