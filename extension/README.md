# KaalSudharak Trace Recorder

## Load in Chrome

1. Open `chrome://extensions` and enable **Developer mode**.
2. Select **Load unpacked** and choose this `extension` folder.
3. Open the KaalSudharak dashboard at `http://localhost:5173/`.
4. On a regular website tab, open the extension popup and select **Record Current Tab**.

The recorder is off by default and is enabled only for the tab where it is toggled on.
It wraps that page's `window.fetch`, records POST requests, measures response latency,
and forwards redacted JSON events to open KaalSudharak dashboard tabs. It does not
capture authorization headers, URL query strings, or non-JSON bodies. JSON properties
with sensitive-looking names and common credential patterns in strings are redacted;
bodies larger than 32 KB are omitted.

The extension does not save captured traffic. Its session storage contains only the
per-tab recording toggle, which is cleared when the browser session ends. Captured
events are forwarded only to KaalSudharak dashboard tabs matching the localhost,
127.0.0.1, or `okmanisheoran.github.io` patterns in `manifest.json`. Add the exact
dashboard host pattern there if you use a different deployment host.
