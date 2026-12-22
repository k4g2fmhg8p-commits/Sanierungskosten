#!/usr/bin/env python3
"""Vor jedem Hochladen ausführen: python3 werkzeug/version.py
Schreibt eine gemeinsame Versionsnummer an alle Programmdateien (index.html und sw.js).
So lädt die App nie alte und neue Dateien gemischt aus dem Zwischenspeicher."""
import hashlib, pathlib, re
W = pathlib.Path(__file__).resolve().parent.parent
D = ['style.css','core.js','logik.js','ki.js','app.js','ansicht.js','schaetzung.js','scanner.js','foerderung.js','pdf.js','cloud.js','sicherung.js','lib/pdf-lib.js','lib/jszip.js']
h = hashlib.sha256()
ix, sw = (W/'index.html').read_text('utf8'), (W/'sw.js').read_text('utf8')
for d in D: h.update((W/d).read_bytes())
h.update(re.sub(r'\?v=\w+', '', ix).encode()); h.update(re.sub(r"VERSION = '\w*'", '', sw).encode())
v = h.hexdigest()[:10]
for d in D:
    ix, n = re.subn(r'((?:src|href)=")' + re.escape(d) + r'(\?v=\w+)?"', rf'\g<1>{d}?v={v}"', ix); assert n == 1, d
sw, n = re.subn(r"VERSION = '\w*'", f"VERSION = '{v}'", sw); assert n == 1
(W/'index.html').write_text(ix, 'utf8'); (W/'sw.js').write_text(sw, 'utf8'); print('Version', v)
