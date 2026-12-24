"""Keep documentation references and the authorized guide in sync."""
from pathlib import Path
import re

guide = Path("docs/guide")
registered = set(re.findall(r'chapter!\("([a-z]+)"\)', Path("src/http/handlers/guide.rs").read_text()))
chapters = {page.stem for page in guide.glob("*.md")}
if registered != chapters:
    raise SystemExit(f"Guide chapter mismatch {registered ^ chapters}")

for page in [Path("README.md"), *Path("docs").rglob("*.md")]:
    for href in re.findall(r'\]\(([^)]+)\)', page.read_text()):
        if href.startswith(("https://", "http://", "#")):
            continue
        if not (page.parent / href.split("#")[0]).exists():
            raise SystemExit(f"Unresolved link {href} in {page}")
