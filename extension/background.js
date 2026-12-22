// Toolbar button: run the downloader in the current tab.
chrome.action.onClicked.addListener((tab) => {
  chrome.scripting
    .executeScript({ target: { tabId: tab.id }, files: ["zip.js", "download.js"] })
    .catch(console.error); // e.g. Safari's start page, where scripts can't run
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // download.js can't read other websites itself, so it asks for their HTML here.
  if (message.fetchHtml) {
    fetchHtml(message.fetchHtml).then(reply, (error) => reply({ error: error.message }));
    return true; // reply comes later
  }
  // Slide decks are printed one at a time: print.js reports back after each one.
  if (message.printDecks) chrome.storage.session.set({ decks: message.printDecks }).then(printNext);
  if (message.deckDone) printNext();
});

async function fetchHtml(url) {
  const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(15000) });
  const isHtml = response.headers.get("content-type")?.includes("html");
  if (!isHtml) await response.body?.cancel();
  return { url: response.url, isFile: !isHtml, html: isHtml ? await response.text() : "" };
}

async function printNext() {
  const { decks = [] } = await chrome.storage.session.get("decks");
  if (!decks.length) return;
  await chrome.storage.session.set({ decks: decks.slice(1) });
  await chrome.tabs.create({ url: decks[0] });
}
