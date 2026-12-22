# Moodle Downloader

Safari extension. Open a Moodle course page, click the toolbar button, and it saves:

- **every file**: documents, notebooks, archives, images, video and audio, including those
  inside folders, text pages, assignments, books and forums, and files linked on other websites
- **all text**: section descriptions, assignments, announcements, book chapters and so on, in
  `Course info.html`, with links that open the downloaded files
- **every reveal.js / Quarto slide deck** (the HTML ones), see below

Files and text arrive as one zip that unpacks to a single folder named after the course.
Files with the same name become `name (2).pdf`. Above 1 GB it is split into several zips.

## Slide decks to PDF

Safari extensions can't use *File → Export as PDF*, so a small Mac script does it:

1. Unpack the zip.
2. Double-click `Export slides.command` and choose the course folder, or single HTML files.

It saves a PDF next to each deck, one page per slide, and skips decks that already have one.
It needs Apple's command line tools (`xcode-select --install`). From a terminal:
`swift export-slides.swift <folder or files>`.

By hand: click the toolbar button while viewing a deck. It switches to export mode, like
pressing `E`. Then choose *File → Export as PDF*. Decks hosted on other websites are not in
the zip, so they need this route.

## Install (Safari 26 or newer)

1. Safari → Settings → Advanced: turn on **Show features for web developers**.
2. Safari → Settings → Developer: click **Add Temporary Extension…** and select the
   `extension` folder.
3. When Safari asks about website access, allow it for all websites, so files and slides
   your lecturers host elsewhere are included. Otherwise allow just your Moodle site.

Safari treats this as a temporary install, so it has to be added again from time to time.
For a permanent one, turn it into an app with Xcode:

    xcrun safari-web-extension-packager extension

To choose where the zip goes, set Safari → Settings → General → *File download location*
to **Ask for each download**.

## Limits

- Lessons, SCORM packages and external tools are not opened, because that can start an attempt.
- Quiz questions are not saved, only the quiz's description page.
- Files over 40 MB on other websites are not downloaded.
- Anything that could not be saved is listed at the end of `Course info.html`.

## Code

| File | Job |
| --- | --- |
| `background.js` | toolbar button, access to other websites |
| `download.js` | walks the links on the page and collects files |
| `info.js` | builds `Course info.html` |
| `zip.js` | writes the zip |
| `../export-slides.swift` | turns HTML slide decks into PDFs |
