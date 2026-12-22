#!/bin/sh
# Double-click to export all slide decks in Downloads as PDFs.
swift "$(dirname "$0")/export-slides.swift" "$@"
