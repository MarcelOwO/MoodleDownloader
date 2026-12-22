// Loaded on every page, but only acts on slide decks opened by this extension.
// The deck was opened with ?print-pdf, which makes reveal.js lay out all slides
// as pages. Wait until that is finished, then open the print dialog.
(async () => {
  if (!new URLSearchParams(location.search).has("moodle-downloader")) return;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  for (let i = 0; i < 60 && !document.querySelector(".pdf-page"); i++) await sleep(500);

  if (document.querySelector(".pdf-page")) {
    await document.fonts.ready;
    await sleep(1500); // let formulas and charts settle
    const closed = new Promise((resolve) => addEventListener("afterprint", resolve, { once: true }));
    window.print();
    await closed;
  } else {
    alert("Moodle Downloader: this deck did not switch to its PDF export mode.");
  }
  chrome.runtime.sendMessage({ deckDone: true });
})();
