# The parts of an extension

| The user wants | Part | In the manifest |
| --- | --- | --- |
| A result about the page in front, after a click | Popup and `chrome.scripting` | `action.default_popup`, `activeTab`, `scripting` |
| Something done with one click, without a window | Service worker, `chrome.action.onClicked` | `action`, `background`, `activeTab`, `scripting` |
| A website that always looks or works differently | Content script | `content_scripts` with the names of the websites |
| Only another look | A CSS file | `content_scripts` with `css` and no `js` |
| Something that stays open next to the page | Side panel | `side_panel.default_path`, `sidePanel` |
| An own page for every new tab | New tab page | `chrome_url_overrides.newtab` |
| An entry for the right mouse button | Service worker, `chrome.contextMenus` | `background`, `contextMenus` |
| A reminder at a certain time | `chrome.alarms` and `chrome.notifications` | `background`, `alarms`, `notifications` |
| Requests that never leave | A list of rules | `declarativeNetRequest` |

Start with one part. Every part more is a place where something can break.

## Where code runs

- **Popup, options, side panel, new tab.** Normal pages with all of `chrome.*`. A popup is gone as soon
  as the user clicks next to it, so save at every change. Largest size: 800 × 600 pixels.
- **Content script.** Sees the page, not its variables, and only `chrome.storage`, `chrome.runtime` and
  `chrome.i18n`. A function for `executeScript({ func })` can use only what is inside of it.
- **Service worker.** No page and no `window`. Chrome ends it after 30 seconds of rest and starts it for
  the next event. So listeners stand at the top level, and what has to last is in `chrome.storage`.

They talk with `chrome.runtime.sendMessage` and `chrome.tabs.sendMessage`. A listener that answers later
returns `true`.

## Data

`chrome.storage.local` holds up to 10 MB, `sync` up to 100 KB and goes to the other computers of the
user. `localStorage` is not there in the service worker, and in a content script it is the one of the
website. Listen to `chrome.storage.onChanged`, and every open part is up to date.

## Content scripts that last

- Many websites build their pages with code and never load a new one. Look with a `MutationObserver` on
  the smallest part that is there from the start, and do the work at most once in each frame.
- Mark what you have done, for example with a `data-` attribute, and skip it the next time.
- Find things by what they mean: `role`, `aria-label`, `article`, `time`, a link that starts with
  `/user/`. Class names such as `x1yc453h` are different next week.
- What you add goes into an own element with `attachShadow({ mode: 'open' })`, so that the styles of the
  website and yours do not mix.
- Do nothing when the thing is not there. Never throw an error into the website.

## Permissions people are not warned about

`activeTab`, `scripting`, `storage`, `alarms`, `contextMenus`, `sidePanel`, `offscreen`. People are warned
about websites, `tabs`, `history`, `bookmarks`, `downloads` and `notifications`. Put what only a few users
need into `optional_permissions`, and ask with `chrome.permissions.request` after a click.
