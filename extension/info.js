// Builds "Course info.html": the text of every visited Moodle page in one file.

// pages: [{ title, url, main }], notSaved: [string]
// localName(url) gives the downloaded file's name for a link, if there is one.
function makeInfo(title, pages, notSaved, localName) {
  const doc = document.implementation.createHTMLDocument(title);
  const add = (parent, tag, text = "") => {
    const el = doc.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  };

  add(doc.head, "meta").setAttribute("charset", "utf-8");
  add(doc.head, "style",
    "body{font:16px/1.5 system-ui;max-width:800px;margin:2em auto;padding:0 1em}" +
    "section{border-top:1px solid #ccc;margin-top:2em}img,video{max-width:100%}" +
    "table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px 8px}");
  add(doc.body, "h1", title);

  for (const page of pages) {
    const main = cleanPage(doc.importNode(page.main, true), page.url, localName);
    if (!main.textContent.trim() && !main.querySelector("img")) continue;
    const section = add(doc.body, "section");
    const link = add(add(section, "h2"), "a", page.title);
    link.href = page.url.href;
    section.append(...main.childNodes);
  }

  if (notSaved.length) {
    const section = add(doc.body, "section");
    add(section, "h2", "Not saved");
    const list = add(section, "ul");
    for (const entry of notSaved) add(list, "li", entry);
  }
  return new TextEncoder().encode(`<!DOCTYPE html>\n${doc.documentElement.outerHTML}`);
}

// Keep the content, drop Moodle's scripts, controls, icons and styling.
function cleanPage(main, base, localName) {
  const junk =
    "script, style, noscript, template, link, button, input, select, textarea, nav, svg, " +
    "img.icon, img.activityicon, img.userpicture, .sr-only, .visually-hidden, .accesshide, .dropdown-menu";
  main.querySelectorAll(junk).forEach((el) => el.remove());

  for (const embed of main.querySelectorAll("iframe, embed, object")) {
    const link = main.ownerDocument.createElement("a");
    const address = embed.getAttribute("src") ?? embed.getAttribute("data") ?? "";
    link.setAttribute("href", address);
    link.textContent = embed.getAttribute("title") || address;
    embed.replaceWith(link);
  }

  for (const el of main.querySelectorAll("*")) {
    for (const { name, value } of [...el.attributes]) {
      if (name === "href" || name === "src") {
        const url = URL.canParse(value, base) ? new URL(value, base) : null;
        const local = url && localName(url);
        if (local) el.setAttribute(name, encodeURIComponent(local));
        else if (url && /^(https?|mailto):$/.test(url.protocol)) el.setAttribute(name, url.href);
        else el.removeAttribute(name);
      } else if (!["alt", "colspan", "rowspan"].includes(name)) {
        el.removeAttribute(name);
      }
    }
    if (el.matches("video, audio")) el.setAttribute("controls", "");
  }
  return main;
}
