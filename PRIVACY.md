# Privacy

x-customize collects, sends and sells no data. It has no server, no analytics and no
telemetry, makes no network requests and loads no remote code: everything ships in the
extension package.

## What is stored

### `chrome.storage.sync`

| Key            | Contents                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------- |
| `settings`     | On/off switch, mode (`single` or `auto`), selected theme ids, font, text size                |
| `favorites`    | Ids of your favorite themes, in the order you starred them                                   |
| `customThemes` | Your custom themes: a generated id (`custom:<uuid>`), the name you gave it, eight hex colors |

With Chrome sync on, Chrome copies these keys between your own signed-in browsers through your
Google account, as for any extension. With sync off, they stay on the device. The extension
itself sends them nowhere.

Chrome keys this storage by extension ID. An unpacked install gets an ID derived from its
folder path, so its settings follow you only to browsers where it was loaded with the same ID.

### `localStorage` on x.com

`xc:boot` holds a JSON copy of the on/off switch, mode, font, text size and the eight hex
colors of the theme or themes in use. It lets the next page load paint your theme before X's
scripts run. It holds no stylesheet text, theme names or ids, and nothing you read or post.

x.com's own scripts can read and change this entry, so the extension treats it as untrusted:
it validates every field on each load, discards the whole entry if anything is unexpected and
builds the stylesheet itself.

## Permissions

- `storage`: saves the settings, favorites and custom themes above.
- Host access to `https://x.com/*`, where the content script applies the theme and shows the
  picker. It reads only the `<html>` `data-theme` attribute, the `theme-color` meta tags and
  X's `night_mode` cookie (to tell whether X is light or dark). It reads no posts, messages,
  account details or other page content.
- `scripting`: injects the content scripts into x.com tabs that were open before the extension
  was installed or updated, so they work without a refresh. Used on `https://x.com/*` only.

One of the content scripts runs in the page itself. It wraps `attachShadow` so the extension
learns when X creates a shadow root and can theme it; it reads no page data and returns every
result unchanged.

The extension has no access to your history, other sites or their cookies. Clicking the
toolbar icon away from x.com switches to an open x.com tab, or opens x.com if there is none.

## Removing your data

Uninstalling removes everything in `chrome.storage`. `xc:boot` stays in x.com's
`localStorage` until you clear x.com's site data; without the extension nothing reads it.

## Contact

Ask privacy questions with the **Other question** issue form. For anything you would rather
not discuss in public, use the private form described in [SECURITY.md](SECURITY.md).
