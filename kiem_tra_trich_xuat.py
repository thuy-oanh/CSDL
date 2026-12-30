import glob, os
from src import extractor
for f in sorted(glob.glob("dataset/*/*/*")):
    r = extractor.extract_text(open(f, "rb").read(), os.path.basename(f))
    print(f"{r.kind:5} {len(r.text):6}  {os.path.basename(f)}  {r.meta}  {r.warnings or ''}")