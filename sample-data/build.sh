#!/bin/sh
# Rebuilds everything. LibreOffice calculates the spreadsheet totals so any reader sees values.
set -e
cd "$(dirname "$0")"
python3 generate.py
for f in submissions/*/schedule-of-values.xlsx; do
  soffice --headless --convert-to xlsx --outdir "$(dirname "$f")/tmp" "$f" >/dev/null 2>&1
  mv "$(dirname "$f")/tmp/schedule-of-values.xlsx" "$f"; rmdir "$(dirname "$f")/tmp"
done
python3 generate.py --emails
python3 check.py
