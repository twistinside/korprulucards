#!/bin/zsh
set -e
cd "${0:A:h}"
mkdir -p data
for faction in Terran Zerg Protoss; do
  source_pdf="$HOME/Downloads/StarCraft-${faction}-P2P-Card-Sheets-A4_EN.pdf"
  local_pdf="data/${faction:l}.pdf"
  if [[ ! -f "$local_pdf" && -f "$source_pdf" ]]; then
    cp "$source_pdf" "$local_pdf"
  fi
done
if [[ ! -x .venv/bin/python ]]; then
  export PATH="/opt/homebrew/bin:$PATH"
  python3.12 -m venv .venv
fi
if ! .venv/bin/python -c "import jsonschema, PIL, pymupdf, pikepdf" 2>/dev/null; then
  .venv/bin/python -m pip install -r requirements.txt
fi
exec .venv/bin/python server.py --open
