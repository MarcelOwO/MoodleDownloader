#!/bin/sh
# Double-click, then choose the folder or HTML slide decks to export as PDFs.
swift "$(dirname "$0")/export-slides.swift" "$@"
