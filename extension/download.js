// Runs in the Moodle page when the toolbar button is clicked.
(async () => {
  if (window.moodleDownloaderRunning) return;
  window.moodleDownloaderRunning = true;

  // Every other file type is downloaded. Recordings would make the zip huge.
  const MEDIA = /\.(mp4|m4v|mov|webm|mkv|avi|wmv|mp3|m4a|wav|ogg)$/i;
  const HTML = /\.html?$/i;
  // Activities that can contain files. Their pages are opened to look inside.
  const ACTIVITY = /\/mod\/(resource|folder|page|assign|url)\/view\.php$/;
  // reveal.js slides, including Quarto's
  const DECK = /class=["'][^"']*\breveal\b|\breveal(\.min|\.esm)?\.(js|css|mjs)\b/i;

  // Clicked while looking at a slide deck: export just that one.
  if (document.querySelector(".reveal > .slides")) {
    location.href = printUrl(location);
    return;
  }

  const status = showStatus();
  const files = [];
  const decks = [];
  const skipped = [];
  const seen = new Set();

  try {
    const links = linksIn(document, location.href);
    for (const [i, link] of links.entries()) {
      status.textContent = `Checking link ${i + 1} of ${links.length}, ${files.length} files so far…`;
      await visit(link, true);
    }
    finish();
  } catch (error) {
    status.textContent = `Moodle Downloader: ${error.message}`;
  } finally {
    window.moodleDownloaderRunning = false;
  }

  // Handle one link. Activities are opened to handle the links inside them, too.
  async function visit(url, lookInside) {
    const name = fileName(url);
    const external = url.origin !== location.origin;
    const activity = !external && lookInside && ACTIVITY.exec(url.pathname)?.[1];
    if (!external && !activity && !name) return;

    // Only "id" is passed on, so links like "edit submission" just open the activity.
    const key = activity ? `${url.pathname}?id=${url.searchParams.get("id")}` : linkKey(url);
    if (seen.has(key)) return;
    seen.add(key);

    let page;
    try {
      if (external) page = await openExternal(url);
      else if (activity) {
        // resource: send the file itself, not a preview. url: show the link, don't follow it.
        const option = activity === "url" ? "forceview=1" : "redirect=1";
        page = await openMoodle(new URL(`${key}&${option}`, url));
      } else page = await openMoodle(url);
    } catch (error) {
      if (error.loggedOut) throw error;
      skipped.push(`${name || url.href} (${error.message})`);
    }
    if (!page) return;

    if (page.isDeck) {
      if (!decks.includes(printUrl(page.url))) decks.push(printUrl(page.url));
    } else {
      const doc = new DOMParser().parseFromString(page.html, "text/html");
      for (const link of linksIn(doc, page.url)) await visit(link, false);
    }
  }

  // Fetch from Moodle. Files are stored; pages and slide decks are returned.
  async function openMoodle(target) {
    const response = await fetch(target);
    const url = new URL(response.url);
    if (url.pathname.includes("/login/")) {
      throw Object.assign(new Error("You are logged out. Log in and try again."), { loggedOut: true });
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const name = fileName(url);
    if (!name) {
      if (fileName(target)) throw new Error("not a file");
      return { url, html: await response.text() };
    }

    const alreadyDone = url.href !== target.href && seen.has(linkKey(url));
    seen.add(linkKey(url));
    if (alreadyDone || MEDIA.test(name)) {
      await response.body?.cancel(); // stop the transfer
      if (!alreadyDone) throw new Error(`video/audio: ${name}`);
      return;
    }

    const data = new Uint8Array(await response.arrayBuffer());
    if (HTML.test(name) && DECK.test(new TextDecoder().decode(data))) return { url, isDeck: true };
    files.push({ name: uniqueName(name), data });
  }

  // Other websites are only checked for slide decks.
  async function openExternal(url) {
    const answer = await chrome.runtime.sendMessage({ fetchHtml: url.href });
    if (answer.error) throw new Error(`could not be checked: ${answer.error}`);
    if (answer.isFile) throw new Error("file on another website, not downloaded");
    if (DECK.test(answer.html)) return { url: new URL(answer.url), isDeck: true };
  }

  // reveal.js switches to its PDF export mode when the address has ?print-pdf.
  // The second parameter tells print.js to take over.
  function printUrl(url) {
    return `${url.origin}${url.pathname}?print-pdf&moodle-downloader`;
  }

  // All links in the main content of a page (not menus or footers).
  function linksIn(doc, base) {
    const main = doc.querySelector("#region-main, [role=main]") ?? doc;
    return [...main.querySelectorAll("a[href], iframe[src], embed[src], object[data]")]
      .map((el) => el.getAttribute("href") ?? el.getAttribute("src") ?? el.getAttribute("data"))
      .filter((link) => URL.canParse(link, base))
      .map((link) => new URL(link, base))
      .filter((url) => /^https?:$/.test(url.protocol));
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

  function cleanName(name) {
    return name.replace(/[\x00-\x1f/\\:]+/g, "_").replace(/\s+/g, " ").replace(/^[. ]+/, "").trim();
  }

  // Two different files with the same name: "sheet.pdf", "sheet (2).pdf"
  function uniqueName(original) {
    const name = cleanName(original);
    const extension = name.match(/(\.tar)?\.[^.]+$/)?.[0] ?? "";
    const stem = name.slice(0, name.length - extension.length);
    const taken = new Set(files.map((file) => file.name.toLowerCase()));
    let result = name;
    for (let n = 2; taken.has(result.toLowerCase()); n++) result = `${stem} (${n})${extension}`;
    return result;
  }

  function finish() {
    status.textContent = files.length
      ? `Done: ${files.length} files. `
      : "No files found on this page.";

    if (files.length) {
      const title = cleanName(document.querySelector("h1")?.textContent || document.title) || "Moodle";
      // Everything goes into one folder, so unpacking never scatters files.
      const entries = files.map(({ name, data }) => ({ name: `${title}/${name}`, data }));
      const save = document.createElement("a");
      save.href = URL.createObjectURL(makeZip(entries));
      save.download = `${title}.zip`;
      save.textContent = "Save again";
      status.append(save);
      save.click();
    }
    if (decks.length) {
      const exportDecks = () => chrome.runtime.sendMessage({ printDecks: decks });
      const print = document.createElement("button");
      print.textContent = "Export again";
      print.onclick = exportDecks;
      status.append(`\nExporting ${decks.length} slide deck(s) as PDF. `, print);
      exportDecks();
    }
    if (skipped.length) {
      const list = document.createElement("div");
      list.style.marginTop = "8px";
      list.textContent = `Skipped:\n${skipped.join("\n")}`;
      status.append(list);
    }
  }

  function showStatus() {
    document.getElementById("moodle-downloader")?.remove();
    const box = document.createElement("div");
    box.id = "moodle-downloader";
    box.style.cssText =
      "position:fixed;right:16px;bottom:16px;z-index:99999;max-width:360px;max-height:50vh;" +
      "overflow:auto;padding:12px 36px 12px 16px;border-radius:8px;background:#fff;color:#111;" +
      "font:14px system-ui;white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 2px 16px #0006";
    const text = document.createElement("div");
    const close = document.createElement("button");
    close.textContent = "×";
    close.ariaLabel = "Close";
    close.style.cssText =
      "position:absolute;top:6px;right:8px;border:0;background:none;color:#111;font-size:20px;cursor:pointer";
    close.onclick = () => box.remove();
    box.append(text, close);
    document.body.append(box);
    return text;
  }
})();
