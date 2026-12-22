// Runs in the Moodle page when the toolbar button is clicked.
(async () => {
  if (window.moodleDownloaderRunning) return;

  // Clicked while looking at a slide deck: export just that one.
  if (document.querySelector(".reveal > .slides")) {
    location.href = printUrl(location);
    return;
  }
  window.moodleDownloaderRunning = true;

  const HTML = /\.html?$/i;
  // reveal.js slides, including Quarto's
  const DECK = /class=["'][^"']*\breveal\b|\breveal(\.min|\.esm)?\.(js|css|mjs)\b/i;
  // Opening these can start an attempt or launch another tool.
  const INTERACTIVE = ["lesson", "scorm", "lti"];
  const INFO = "Course info.html";
  const PART_SIZE = 1e9; // start another zip after 1 GB

  const title = cleanName(document.querySelector("h1")?.textContent || document.title) || "Moodle";
  const box = showBox();
  const seen = new Set(); // links already handled
  const saved = new Map(); // link -> file name in the zip
  const names = new Set([INFO.toLowerCase()]);
  const pages = []; // for the info file
  const decks = [];
  const skipped = [];
  let files = []; // waiting to be zipped
  let size = 0;
  let count = 0;
  let parts = 0;

  try {
    const start = new URL(location.href);
    const kind = pageKind(start);
    seen.add(linkKey(start));
    await openMoodle(start); // fetched again: the visible page has formulas already converted
    const links = linksIn(document, start);
    for (const [i, link] of links.entries()) {
      box.status.textContent = `Checking link ${i + 1} of ${links.length}, ${count} files so far…`;
      await visit(link, kind);
    }
    finish();
  } catch (error) {
    box.status.textContent = `Moodle Downloader: ${error.message}`;
  } finally {
    window.moodleDownloaderRunning = false;
  }

  // Handle one link, and the links on the page behind it.
  // from: the kind of page the link was found on ("course" or "activity").
  async function visit(url, from) {
    const external = url.origin !== location.origin;
    const target = external || fileName(url) ? url : pageToOpen(url, from);
    if (!target) return;

    const key = linkKey(target);
    if (seen.has(key)) return;
    seen.add(key);

    try {
      if (external) return await openExternal(url);

      const type = /\/mod\/(\w+)\/view\.php$/.exec(target.pathname)?.[1];
      if (INTERACTIVE.includes(type)) throw new Error("interactive, open it yourself");

      let page;
      if (type === "book") {
        // The print view has all chapters on one page.
        const print = new URL(target.href.replace("/view.php", "/tool/print/index.php"));
        page = await openMoodle(print).catch((error) => {
          if (error.loggedOut) throw error;
          return openMoodle(target);
        });
      } else {
        const address = new URL(target);
        // resource: send the file, not a preview. url: show the link, don't follow it.
        if (type === "resource") address.searchParams.set("redirect", 1);
        if (type === "url") address.searchParams.set("forceview", 1);
        page = await openMoodle(address, key);
      }
      if (!page) return;
      for (const link of linksIn(page.doc, page.url)) await visit(link, pageKind(target));
    } catch (error) {
      if (error.loggedOut) throw error;
      skipped.push(`${fileName(url) || url.href} (${error.message})`);
    }
  }

  function pageKind(url) {
    return /\/course\/(view|section)\.php$/.test(url.pathname) ? "course" : "activity";
  }

  // Decide whether a Moodle page is worth opening. The address is rebuilt from
  // known parameters only, so links like "edit" or "delete" can't do anything.
  function pageToOpen(url, from) {
    const path = url.pathname;
    const pick = (...keys) => {
      const target = new URL(path, url);
      for (const key of keys) {
        const value = url.searchParams.get(key);
        if (/^\d+$/.test(value)) target.searchParams.set(key, value);
      }
      return target.search ? target : null;
    };

    if (path.endsWith("/mod/forum/discuss.php")) return pick("d");
    if (path.endsWith("/mod/forum/view.php") && url.searchParams.get("p") > 0) return pick("id", "f", "p");
    if (from !== "course") return null;
    if (/\/mod\/\w+\/view\.php$/.test(path)) return pick("id");

    // Sections on their own page, but only when starting from the whole course.
    const start = new URL(location.href);
    if (!start.pathname.endsWith("/course/view.php") || start.searchParams.has("section")) return null;
    if (path.endsWith("/course/section.php")) return pick("id");
    const sameCourse = path === start.pathname && url.searchParams.get("id") === start.searchParams.get("id");
    return sameCourse && url.searchParams.get("section") > 0 ? pick("id", "section") : null;
  }

  // Fetch from Moodle. Files are stored; for pages, the text is kept and the page returned.
  async function openMoodle(target, key = linkKey(target)) {
    const response = await fetch(target);
    const url = new URL(response.url);
    if (url.pathname.includes("/login/")) {
      throw Object.assign(new Error("You are logged out. Log in and try again."), { loggedOut: true });
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const name = fileName(url);
    if (!name) {
      if (fileName(target)) throw new Error("not a file");
      const doc = new DOMParser().parseFromString(await response.text(), "text/html");
      const heading = doc.querySelector("h1")?.textContent.trim() || doc.title;
      pages.push({ title: heading, url: target, main: mainContent(doc) });
      return { url, doc };
    }

    const fileKey = linkKey(url);
    if (saved.has(fileKey)) {
      await response.body?.cancel(); // have it already
    } else {
      seen.add(fileKey);
      const data = new Uint8Array(await response.arrayBuffer());
      if (HTML.test(name) && DECK.test(new TextDecoder().decode(data))) addDeck(url);
      saved.set(fileKey, addFile(name, data));
    }
    saved.set(key, saved.get(fileKey));
  }

  // Other websites: save linked files and slide decks, ignore ordinary web pages.
  async function openExternal(url) {
    const answer = await chrome.runtime.sendMessage({ fetchExternal: url.href });
    if (answer.error) throw new Error(answer.error);
    if (answer.base64 !== undefined) {
      const data = Uint8Array.from(atob(answer.base64), (char) => char.charCodeAt(0));
      saved.set(linkKey(url), addFile(answer.name, data));
    } else if (DECK.test(answer.html)) addDeck(new URL(answer.url));
  }

  function addDeck(url) {
    if (!decks.includes(printUrl(url))) decks.push(printUrl(url));
  }

  // reveal.js switches to its PDF export mode when the address has ?print-pdf.
  // The second parameter tells print.js to take over.
  function printUrl(url) {
    return `${url.origin}${url.pathname}?print-pdf&moodle-downloader`;
  }

  // Main content of a page, without menus and footers.
  function mainContent(doc) {
    return doc.querySelector("#region-main, [role=main]") ?? doc.body;
  }

  function linksIn(doc, base) {
    const urls = [];
    const media = "img[src], video[src], audio[src], source[src]";
    const all = `a[href], iframe[src], embed[src], object[data], ${media}`;
    for (const el of mainContent(doc).querySelectorAll(all)) {
      const link = el.getAttribute("href") ?? el.getAttribute("src") ?? el.getAttribute("data");
      if (!URL.canParse(link, base)) continue;
      const url = new URL(link, base);
      if (!/^https?:$/.test(url.protocol)) continue;
      if (el.matches(media) && !fileName(url)) continue; // icons
      if (url.pathname.includes("/user/icon/")) continue; // profile pictures
      // This section's content is already on the page.
      if (pageKind(url) === "course" && el.closest("li.section")?.querySelector(".activity")) continue;
      urls.push(url);
    }
    return urls;
  }

  // Moodle serves every uploaded file through pluginfile.php/…/name.pdf
  // Returns "" for anything else.
  function fileName(url) {
    if (url.origin !== location.origin || !url.pathname.includes("pluginfile.php")) return "";
    const name = (url.searchParams.get("file") ?? url.pathname).split("/").pop();
    try {
      return decodeURIComponent(name);
    } catch {
      return name;
    }
  }

  // Ignores ?forcedownload=1 on Moodle files, so the same file isn't fetched twice.
  function linkKey(url) {
    return url.origin + url.pathname + (fileName(url) ? url.searchParams.get("file") ?? "" : url.search);
  }

  // Name of the downloaded file behind a link, for the info file.
  function localName(url) {
    const direct = url.origin !== location.origin || fileName(url);
    const target = direct ? url : pageToOpen(url, "course");
    return target && saved.get(linkKey(target));
  }

  function cleanName(name) {
    return name.replace(/[\x00-\x1f/\\:]+/g, "_").replace(/\s+/g, " ").replace(/^[. ]+/, "").trim();
  }

  // Two different files with the same name: "sheet.pdf", "sheet (2).pdf"
  function uniqueName(original) {
    const name = cleanName(original) || "file";
    const extension = name.match(/(\.tar)?\.[^.]+$/)?.[0] ?? "";
    const stem = name.slice(0, name.length - extension.length);
    let result = name;
    for (let n = 2; names.has(result.toLowerCase()); n++) result = `${stem} (${n})${extension}`;
    names.add(result.toLowerCase());
    return result;
  }

  function addFile(original, data) {
    if (size && size + data.length > PART_SIZE) saveZip();
    const name = uniqueName(original);
    files.push({ name, data });
    size += data.length;
    count++;
    return name;
  }

  function saveZip() {
    parts++;
    // Everything goes into one folder, so unpacking never scatters files.
    const entries = files.map(({ name, data }) => ({ name: `${title}/${name}`, data }));
    const link = document.createElement("a");
    link.href = URL.createObjectURL(makeZip(entries));
    link.download = parts > 1 ? `${title} (part ${parts}).zip` : `${title}.zip`;
    link.textContent = `Save again: ${link.download}`;
    link.style.display = "block";
    box.details.append(link);
    link.click();
    files = [];
    size = 0;
  }

  function finish() {
    files.push({ name: INFO, data: makeInfo(title, pages, skipped, localName) });
    saveZip();
    box.status.textContent = `Done: ${count} files and the text of ${pages.length} pages.`;

    if (decks.length) {
      const exportDecks = () => chrome.runtime.sendMessage({ printDecks: decks });
      const again = document.createElement("button");
      again.textContent = "Export again";
      again.onclick = exportDecks;
      box.details.append(`Exporting ${decks.length} slide deck(s) as PDF. `, again);
      exportDecks();
    }
    if (skipped.length) {
      const list = document.createElement("div");
      list.style.marginTop = "8px";
      list.textContent = `Not saved:\n${skipped.join("\n")}`;
      box.details.append(list);
    }
  }

  function showBox() {
    document.getElementById("moodle-downloader")?.remove();
    const outer = document.createElement("div");
    outer.id = "moodle-downloader";
    outer.style.cssText =
      "position:fixed;right:16px;bottom:16px;z-index:99999;max-width:360px;max-height:50vh;" +
      "overflow:auto;padding:12px 36px 12px 16px;border-radius:8px;background:#fff;color:#111;" +
      "font:14px system-ui;white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 2px 16px #0006";
    const status = document.createElement("div");
    const details = document.createElement("div");
    const close = document.createElement("button");
    close.textContent = "×";
    close.ariaLabel = "Close";
    close.style.cssText =
      "position:absolute;top:6px;right:8px;border:0;background:none;color:#111;font-size:20px;cursor:pointer";
    close.onclick = () => outer.remove();
    outer.append(status, details, close);
    document.body.append(outer);
    return { status, details };
  }
})();
