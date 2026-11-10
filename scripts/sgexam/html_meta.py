#!/usr/bin/env python3
"""Parse sgexam HTML download pages into a metadata index."""
import json, re, html, glob, os

RAW = os.path.join(os.path.dirname(__file__), "../../data/raw/sgexam")
OUT = os.path.join(os.path.dirname(__file__), "../../data/processed/sgexam/html_meta.json")

TITLE_RE = re.compile(r"<title>(.*?)\s*\|\s*SG Exam")

def parse_title(t):
    # e.g. "2024-P4-Higher Chinese-End Of Year Exam-Tao Nan.pdf"
    t = t.strip().removesuffix(".pdf")
    parts = t.split("-")
    if len(parts) < 3 or not re.fullmatch(r"(19|20)\d\d", parts[0]):
        return None  # category page, not a paper page
    year = parts[0]
    level = parts[1]  # P2..P6
    school = parts[-1].strip()
    # subject = second field; type = everything between
    subject = parts[2] if len(parts) > 3 else ""
    extype = " ".join(parts[3:-1]) if len(parts) > 4 else ""
    return {"title": t, "year": int(year), "level": level, "subject": subject,
            "exam_type": extype, "school": school}

def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    rows = []
    for f in glob.glob(os.path.join(RAW, "*.html")):
        with open(f, encoding="utf-8", errors="ignore") as fh:
            head = fh.read(20000)
        m = TITLE_RE.search(head)
        if not m:
            continue
        title = html.unescape(m.group(1))
        meta = parse_title(title)
        if not meta:
            continue
        meta["html_file"] = os.path.basename(f)
        # google drive download link if present
        g = re.search(r'https://drive\.google\.com/uc\?export=download&amp;id=([\w-]+)', head)
        if g:
            meta["gdrive_id"] = g.group(1)
        rows.append(meta)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(rows, fh, ensure_ascii=False, indent=1)
    # summary
    from collections import Counter
    print(f"parsed {len(rows)} paper pages")
    print("levels:", Counter(r['level'] for r in rows))
    print("subjects:", Counter(r['subject'] for r in rows).most_common(15))

if __name__ == "__main__":
    main()
