# Moodle Downloader

Safari extension. Open a Moodle course page, click the toolbar button, and it saves:

- **every file**: documents, notebooks, archives, images, video and audio, including those
  inside folders, text pages, assignments, books and forums, and files linked on other websites
- **all text**: section descriptions, assignments, announcements, book chapters and so on, in
  `Course info.html`, with links that open the downloaded files
- **every reveal.js / Quarto slide deck** (the HTML ones), by opening it in its PDF
  export mode and then opening the print dialog: choose *PDF → Save as PDF*

Files and text arrive as one zip that unpacks to a single folder named after the course.
Files with the same name become `name (2).pdf`. Above 1 GB it is split into several zips.

Clicking the button while viewing a slide deck exports just that deck.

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
- Safari does not let extensions save a PDF silently, so each slide deck needs one
  click in the print dialog.
- Files over 40 MB on other websites are not downloaded.
- Anything that could not be saved is listed at the end of `Course info.html`.

## Code

| File | Job |
| --- | --- |
| `background.js` | toolbar button, slide deck queue |
| `download.js` | walks the links on the page and collects files |
| `info.js` | builds `Course info.html` |
| `zip.js` | writes the zip |
| `print.js` | waits for a deck's export mode, then prints |
