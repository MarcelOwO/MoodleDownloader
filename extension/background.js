// Toolbar button: run the downloader in the current tab.
chrome.action.onClicked.addListener((tab) => {
  chrome.scripting
    .executeScript({ target: { tabId: tab.id }, files: ["zip.js", "info.js", "download.js"] })
    .catch(console.error); // e.g. Safari's start page, where scripts can't run
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // download.js can't read other websites itself, so it asks here.
  if (message.fetchExternal) {
    fetchExternal(message.fetchExternal).then(reply, (error) => reply({ error: error.message }));
    return true; // reply comes later
  }
  // Slide decks are printed one at a time: print.js reports back after each one.
  if (message.printDecks) chrome.storage.session.set({ decks: message.printDecks }).then(printNext);
  if (message.deckDone) printNext();
});

// Returns { url, html } for a web page or { name, base64 } for a file.
async function fetchExternal(url) {
  const MAX_SIZE = 40e6; // browsers limit the size of a message
  const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const type = response.headers.get("content-type") ?? "";
  if (type.includes("html")) return { url: response.url, html: await response.text() };

  const tooBig = new Error("over 40 MB on another website, download it yourself");
  if (Number(response.headers.get("content-length")) > MAX_SIZE) {
    await response.body?.cancel();
    throw tooBig;
  }
  const data = new Uint8Array(await response.arrayBuffer());
  if (data.length > MAX_SIZE) throw tooBig;

  let binary = "";
  for (let i = 0; i < data.length; i += 0x8000) {
    binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
  }
  return { name: externalName(response, type), base64: btoa(binary) };
}

function externalName(response, type) {
  const header = response.headers.get("content-disposition") ?? "";
  let name =
    header.match(/filename\*=UTF-8''([^;]+)/i)?.[1] ??
    header.match(/filename="?([^";]+)/i)?.[1] ??
    new URL(response.url).pathname.split("/").pop();
  try {
    name = decodeURIComponent(name);
  } catch {} // not encoded
  if (type.includes("pdf") && !/\.pdf$/i.test(name)) name += ".pdf"; // e.g. arXiv
  return name;
}

async function printNext() {
  const { decks = [] } = await chrome.storage.session.get("decks");
  if (!decks.length) return;
  await chrome.storage.session.set({ decks: decks.slice(1) });
  await chrome.tabs.create({ url: decks[0] });
}
