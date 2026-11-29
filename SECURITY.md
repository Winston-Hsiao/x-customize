# Security policy

Report vulnerabilities privately: on the repository page, open **Security → Report a
vulnerability**, or go straight to
<https://github.com/Winston-Hsiao/x-customize/security/advisories/new>. Do not open a public
issue.

Include the extension version, Chrome version, steps to reproduce and the impact. You get an
acknowledgement within a week. The advisory is published once a fix ships, crediting you
unless you ask otherwise. Only the latest release receives fixes.

Use the same private form for other sensitive reports, such as privacy or code-of-conduct
concerns.

## Scope

x-customize runs a content script on `https://x.com/*` and makes no network requests. Its
permissions and what they are for are in [PRIVACY.md](PRIVACY.md#permissions). In scope, for
example:

- a share code or stored theme that injects CSS or script beyond color values;
- data from x.com pages leaking into extension storage or anywhere else;
- x.com or another site reading or changing the extension's stored data, or operating the
  picker, beyond the documented [`xc:boot` entry](PRIVACY.md#localstorage-on-xcom).

Report bugs in x.com itself to X.
