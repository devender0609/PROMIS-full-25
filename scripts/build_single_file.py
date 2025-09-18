#!/usr/bin/env python3

import base64, json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
html = (ROOT/"index.html").read_text(encoding="utf-8")
css = (ROOT/"styles"/"styles.css").read_text(encoding="utf-8")
js  = (ROOT/"scripts"/"app.js").read_text(encoding="utf-8")
cw  = (ROOT/"models"/"crosswalk.json").read_text(encoding="utf-8")
logo = (ROOT/"assets"/"logo.png").read_bytes()
logo_b64 = "data:image/png;base64," + base64.b64encode(logo).decode("ascii")

html_inlined = html
html_inlined = re.sub(r'<link rel="stylesheet"[^>]+>', f"<style>\\n{css}\\n</style>", html_inlined)
html_inlined = html_inlined.replace('src="scripts/app.js"', "")
html_inlined = html_inlined.replace('src="assets/logo.png"', logo_b64)
html_inlined = html_inlined.replace('</body>', f'<script>const CROSSWALK={cw};\\n{js}\\n</script></body>')

out = ROOT/"index.single.html"
out.write_text(html_inlined, encoding="utf-8")
print("Wrote single-file build:", out)
