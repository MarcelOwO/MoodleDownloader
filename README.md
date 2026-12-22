# Moodle Downloader

Safari extension. Open a Moodle course page, click the toolbar button, and it saves:

- **every file** linked on the page (PDF, zip, tar, ipynb, code, Office, ...), including
  those inside folders, text pages and assignments, as one zip. It unpacks to a single
  folder named after the course; files with the same name become `name (2).pdf`
- **every reveal.js / Quarto slide deck** (the HTML ones), by opening it in its PDF
  export mode and then opening the print dialog: choose *PDF → Save as PDF*

Clicking the button while viewing a slide deck exports just that deck.

## Install (Safari 26 or newer)

1. Safari → Settings → Advanced: turn on **Show features for web developers**.
2. Safari → Settings → Developer: click **Add Temporary Extension…** and select the
   `extension` folder.
3. When Safari asks about website access, allow it for your Moodle site. Allow it for
   other sites too if your lecturers host slides elsewhere.

Safari treats this as a temporary install, so it has to be added again from time to time.
For a permanent one, turn it into an app with Xcode:

    xcrun safari-web-extension-packager extension

To choose where the zip goes, set Safari → Settings → General → *File download location*
to **Ask for each download**.

## Limits

- It covers the page you are on. If a course shows one section per page, click once per section.
- Safari does not let extensions save a PDF silently, so each slide deck needs one
  click in the print dialog.
- Videos, audio and files hosted on other websites are listed, not downloaded.

## Code

| File | Job |
| --- | --- |
| `background.js` | toolbar button, slide deck queue |
| `download.js` | walks the links on the page and collects files |
| `zip.js` | writes the zip |
| `print.js` | waits for a deck's export mode, then prints |
