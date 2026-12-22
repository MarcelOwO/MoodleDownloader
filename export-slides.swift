// Turns downloaded HTML slide decks (Quarto / reveal.js) into PDFs.
//
//   swift export-slides.swift [folder or file ...]
//
// Without arguments, it asks for the folder or files in a Finder dialog.
//
// Same as doing it by hand in Safari: press E, wait, File > Export as PDF.
// Each PDF is saved next to its deck, one page per slide. Decks that already
// have a PDF with the same name are skipped.

import AppKit
import PDFKit
import UniformTypeIdentifiers
import WebKit

// Once the export layout is finished, returns [x, y, width, height] of every slide.
let slidePositions = """
    (() => {
      const slides = [...document.querySelectorAll('.pdf-page')];
      if (!slides.length || document.fonts.status !== 'loaded') return null;
      if ([...document.images].some((image) => !image.complete)) return null;
      return slides.map((slide) => {
        const box = slide.getBoundingClientRect();
        return [box.x + scrollX, box.y + scrollY, box.width, box.height];
      });
    })()
    """

final class Exporter: NSObject, WKNavigationDelegate {
    private var decks: [URL]
    private var failures = 0
    private let window: NSWindow
    private var webView = WKWebView()

    // State of the deck being exported
    private var previous: [[Double]] = []
    private var attempts = 0
    private var pdf = PDFDocument()
    private var parts: [PDFDocument] = []

    init(decks: [URL]) {
        self.decks = decks
        // The window has to be visible, otherwise WebKit pauses the page.
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1200, height: 800),
            styleMask: [.titled], backing: .buffered, defer: false)
        window.title = "Exporting slides…"
        super.init()
    }

    func next() {
        guard let deck = decks.first else {
            print(failures == 0 ? "Done." : "Done, \(failures) failed.")
            exit(failures == 0 ? 0 : 1)
        }
        print("\(deck.lastPathComponent) … ", terminator: "")
        fflush(stdout)

        previous = []
        attempts = 0
        pdf = PDFDocument()
        parts = []

        webView = WKWebView(frame: NSRect(x: 0, y: 0, width: 1200, height: 800))
        webView.navigationDelegate = self
        window.contentView = webView
        window.center()
        window.orderFrontRegardless()

        // What pressing E does. Older decks use print-pdf, newer ones view=print.
        var address = URLComponents(url: deck, resolvingAgainstBaseURL: false)!
        address.query = "print-pdf&view=print"
        webView.loadFileURL(address.url!, allowingReadAccessTo: deck.deletingLastPathComponent())
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        waitForSlides()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        finish(error: error.localizedDescription)
    }

    func webView(
        _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error
    ) {
        finish(error: error.localizedDescription)
    }

    // Check every second until the slide positions stop changing.
    private func waitForSlides() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
            self.webView.evaluateJavaScript(slidePositions) { result, _ in
                let slides = result as? [[Double]] ?? []
                self.attempts += 1
                if !slides.isEmpty && slides == self.previous {
                    self.export(slides, index: 0)
                } else if self.attempts > 60 {
                    self.finish(error: "did not switch to export mode")
                } else {
                    self.previous = slides
                    self.waitForSlides()
                }
            }
        }
    }

    private func export(_ slides: [[Double]], index: Int) {
        guard index < slides.count else {
            finish(error: nil)
            return
        }
        let slide = slides[index]
        let configuration = WKPDFConfiguration()
        configuration.rect = CGRect(x: slide[0], y: slide[1], width: slide[2], height: slide[3])
        webView.createPDF(configuration: configuration) { result in
            switch result {
            case .success(let data):
                guard let part = PDFDocument(data: data), let page = part.page(at: 0) else {
                    self.finish(error: "slide \(index + 1) came out empty")
                    return
                }
                self.parts.append(part)  // keeps the page's contents in memory
                self.pdf.insert(page, at: self.pdf.pageCount)
                self.export(slides, index: index + 1)
            case .failure(let error):
                self.finish(error: error.localizedDescription)
            }
        }
    }

    private func finish(error: String?) {
        let deck = decks.removeFirst()
        if let error {
            failures += 1
            print("failed: \(error)")
        } else if pdf.write(to: pdfURL(for: deck)) {
            print("\(pdf.pageCount) slides")
        } else {
            failures += 1
            print("failed: could not write the PDF")
        }
        next()
    }
}

func pdfURL(for deck: URL) -> URL {
    deck.deletingPathExtension().appendingPathExtension("pdf")
}

func isDeck(_ file: URL) -> Bool {
    guard ["html", "htm"].contains(file.pathExtension.lowercased()),
        let data = try? Data(contentsOf: file)
    else { return false }
    let html = String(decoding: data, as: UTF8.self)
    return html.range(of: #"class=["']reveal\b"#, options: .regularExpression) != nil
}

func htmlFiles(in location: URL) -> [URL] {
    var isFolder: ObjCBool = false
    guard FileManager.default.fileExists(atPath: location.path, isDirectory: &isFolder) else {
        print("Not found: \(location.path)")
        return []
    }
    guard isFolder.boolValue else { return [location] }
    let files = FileManager.default.enumerator(
        at: location, includingPropertiesForKeys: nil,
        options: [.skipsHiddenFiles, .skipsPackageDescendants])
    return files?.compactMap { $0 as? URL } ?? []
}

func askForLocations() -> [URL] {
    let panel = NSOpenPanel()
    panel.message = "Choose a course folder, or the HTML slide decks themselves."
    panel.prompt = "Export"
    panel.canChooseDirectories = true
    panel.canChooseFiles = true
    panel.allowsMultipleSelection = true
    panel.allowedContentTypes = [.html]
    NSApplication.shared.activate(ignoringOtherApps: true)
    return panel.runModal() == .OK ? panel.urls : []
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)

let arguments = CommandLine.arguments.dropFirst()
let locations = arguments.isEmpty ? askForLocations() : arguments.map { URL(fileURLWithPath: $0) }
if locations.isEmpty {
    print("Nothing selected.")
    exit(0)
}

let decks = locations.flatMap(htmlFiles).filter { file in
    guard isDeck(file) else { return false }
    let hasPDF = FileManager.default.fileExists(atPath: pdfURL(for: file).path)
    if hasPDF { print("\(file.lastPathComponent) … skipped, already has a PDF") }
    return !hasPDF
}
print("\(decks.count) slide deck(s) to export")

let exporter = Exporter(decks: decks)
DispatchQueue.main.async { exporter.next() }
app.run()
