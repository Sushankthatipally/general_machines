import sys
from pypdf import PdfReader
r = PdfReader(sys.argv[1])
print("PAGES", len(r.pages))
start = int(sys.argv[2]) if len(sys.argv) > 2 else 0
end = int(sys.argv[3]) if len(sys.argv) > 3 else len(r.pages)
for i in range(start, min(end, len(r.pages))):
    t = r.pages[i].extract_text() or ""
    print(f"=== page {i+1} chars={len(t)}")
    print(t)
