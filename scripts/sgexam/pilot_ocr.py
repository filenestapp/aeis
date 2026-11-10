#!/usr/bin/env python3
"""Pilot pipeline: sample PDFs -> render -> tesseract OCR -> classify -> segment questions -> JSON."""
import json, os, re, glob, random, subprocess, sys, tempfile
from concurrent.futures import ProcessPoolExecutor

BASE = os.path.join(os.path.dirname(__file__), "../../data/raw/sgexam")
OUTDIR = os.path.join(os.path.dirname(__file__), "../../data/processed/sgexam/pilot")

SAMPLE_N = 50
SEED = 42

FOOTER_RE = re.compile(
    r"P(?P<lvl>[1-6])\s*(?P<sub>Eng|Math|Sci|CL|Chi|Chinese|MT|HCL)[a-z/ ]*(?:T(?P<term>[1-2|]))?",
    re.IGNORECASE)
SECTION_RE = re.compile(
    r"^\s*(Section\s+[A-Z0-9]+|Paper\s+\d|Part\s+[A-Z0-9]+)\b[:.]?\s*(.*)", re.IGNORECASE)
QNUM_RE = re.compile(r"^\s*(\d{1,2})\s*[.)\]]?\s+(?=[A-Z\u201c(\"'])")
CHOICE_RE = re.compile(r"^\s*\(([1-4])\)\s+(.*)")
MARKS_RE = re.compile(r"(\d+)\s*(?:x|×)\s*(\d+)\s*marks?|\((\d+)\s*marks?\)", re.IGNORECASE)

FOOTER_CODE_RE = re.compile(
    r"(?:(?P<sub1>EL|MA|SC|CL|HCL|ENG|MATH|SCI|MT)\s*/\s*P(?P<lvl1>[1-6])"
    r"|P(?P<lvl2>[1-6])\s*/\s*(?P<sub2>EL|MA|SC|CL|HCL|ENG|MATH|SCI|MT))\b")
ABBR_MAP = {"el": "English", "eng": "English", "ma": "Maths", "math": "Maths",
            "sc": "Science", "sci": "Science", "cl": "Chinese", "mt": "Chinese",
            "hcl": "Higher Chinese"}
EXAM_CODE_RE = re.compile(r"\b(CA1|CA2|SA1|SA2|T1WA|T2WA|Quiz\s*\d?)\b", re.IGNORECASE)

PAGE1_KW = {
    "subject": [("higher chinese", "Higher Chinese"), ("chinese", "Chinese"),
                ("mathematics", "Maths"), ("english language", "English"), ("english", "English"),
                ("science", "Science")],
}
LVL_KW = re.compile(r"(?:primary\s*(?:one|two|three|four|five|six)?\s*)?\bP?([1-6])\b", re.I)
WORD2NUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6}

def classify_page1(p1):
    t = p1.lower()
    subj = next((name for kw, name in PAGE1_KW["subject"] if kw in t), None)
    lvl = None
    m = re.search(r"primary\s+(one|two|three|four|five|six)", t)
    if m: lvl = str(WORD2NUM[m.group(1)])
    else:
        m = re.search(r"\bP([1-6])\b", t)
        if m: lvl = m.group(1)
    return lvl, subj

def ocr_pdf(pdf_path):
    """Render at 200dpi and OCR each page. Returns list of page texts."""
    pages = []
    with tempfile.TemporaryDirectory() as td:
        subprocess.run(["pdftoppm", "-png", "-r", "200", pdf_path,
                        os.path.join(td, "p")], check=False,
                       stderr=subprocess.DEVNULL)
        for img in sorted(glob.glob(os.path.join(td, "p-*.png"))):
            r = subprocess.run(["tesseract", img, "stdout", "--psm", "4"],
                               capture_output=True, text=True)
            pages.append(r.stdout)
    return pages

def clean_text(t):
    t = re.sub(r"www\.sgexam\.com\s*", "", t)
    t = re.sub(r"[ \t]+\n", "\n", t)
    return t.strip()

def classify(pages_text):
    """Guess level/subject/term from footers/headers across pages."""
    from collections import Counter
    lv, sb, tm = Counter(), Counter(), Counter()
    for t in pages_text:
        lines = [l for l in t.split("\n") if l.strip()]
        # footer/header code appears in the first or last 2 lines, e.g. "MA/P3/SA2f", "EL/P3/T2WA/2021"
        for ln in (lines[:2] + lines[-2:]) if lines else []:
            f = FOOTER_CODE_RE.search(ln)
            if f:
                lvl = f.group("lvl1") or f.group("lvl2")
                sub = (f.group("sub1") or f.group("sub2")).lower()
                lv[lvl] += 1
                sb[ABBR_MAP.get(sub, sub)] += 1
            e = EXAM_CODE_RE.search(ln)
            if e:
                tm[e.group(1).upper()] += 1
    return (lv.most_common(1)[0][0] if lv else None,
            sb.most_common(1)[0][0] if sb else None,
            tm.most_common(1)[0][0] if tm else None)

def segment(pages_text):
    """Split OCR text into sections and questions, tracking source page per question."""
    sections, cur_sec = [], {"section": "default", "header": "", "marks": None, "questions": []}
    cur_q, last_no = None, 0
    for pi, pt in enumerate(pages_text, 1):
        for ln in (l.rstrip() for l in pt.split("\n")):
            s = SECTION_RE.match(ln)
            if s:
                if cur_q: cur_sec["questions"].append(cur_q); cur_q = None
                sections.append(cur_sec)
                mk = MARKS_RE.search(ln + " " + (s.group(2) or ""))
                cur_sec = {"section": s.group(1).strip(), "header": (s.group(2) or "").strip(),
                           "marks": mk.group(0) if mk else None, "questions": []}
                continue
            q = QNUM_RE.match(ln)
            # accept a question number if it advances or restarts (OCR may skip numbers)
            if q:
                no = int(q.group(1))
                if no > last_no or no == 1:
                    if cur_q: cur_sec["questions"].append(cur_q)
                    cur_q = {"no": no, "page": pi, "stem": ln[q.end(1):].strip(),
                             "options": [], "type": None}
                    last_no = no
                    continue
            c = CHOICE_RE.match(ln)
            if c and cur_q:
                cur_q["options"].append({"key": c.group(1), "text": c.group(2).strip()})
                if len(cur_q["options"]) >= 2: cur_q["type"] = "mcq"
                continue
            if cur_q is not None:
                cur_q["stem"] += " " + ln.strip()
            elif ln.strip() and not cur_sec["header"]:
                cur_sec["header"] = (cur_sec["header"] + " " + ln.strip()).strip()[:200]
    if cur_q: cur_sec["questions"].append(cur_q)
    sections.append(cur_sec)
    return [s for s in sections if s["questions"] or s["header"]]

def process(pdf_path):
    name = os.path.basename(pdf_path)
    try:
        pages = ocr_pdf(pdf_path)
    except Exception as e:
        return {"pdf": name, "error": str(e)}
    pages = [clean_text(p) for p in pages]
    # skip near-empty pages
    real = [p for p in pages if len(p) > 100]
    lvl, subj, term = classify(pages)
    p1_lvl, p1_subj = classify_page1(pages[0]) if pages else (None, None)
    lvl = lvl or p1_lvl
    subj = subj or p1_subj
    # crude CJK detection: eng OCR on Chinese pages yields garbage with few real words
    cjk = sum(1 for p in pages if re.search(r"[\u4e00-\u9fff]", p))
    nq = sum(len(s["questions"]) for s in segment(pages))
    return {
        "pdf": name,
        "n_pages": len(pages),
        "n_content_pages": len(real),
        "classified": {"level": lvl, "subject": subj, "term": term},
        "cjk_pages": cjk,
        "n_questions_detected": nq,
        "page_texts": pages,
    }

def main():
    random.seed(SEED)
    pdfs = sorted(glob.glob(os.path.join(BASE, "*.pdf")))
    sample = random.sample(pdfs, min(SAMPLE_N, len(pdfs)))
    os.makedirs(OUTDIR, exist_ok=True)
    results = []
    with ProcessPoolExecutor(max_workers=8) as ex:
        for i, res in enumerate(ex.map(process, sample), 1):
            results.append(res)
            print(f"[{i}/{len(sample)}] {res['pdf'][:16]}… pages={res.get('n_pages')} "
                  f"cls={res.get('classified')} nq={res.get('n_questions_detected')}", flush=True)
    # full: raw OCR + segmentation per pdf
    for res in results:
        if "error" in res: continue
        res2 = dict(res)
        res2["sections"] = segment(res2["page_texts"])
        with open(os.path.join(OUTDIR, res["pdf"].replace(".pdf", ".json")), "w") as fh:
            json.dump(res2, fh, ensure_ascii=False, indent=1)
    with open(os.path.join(OUTDIR, "_summary.json"), "w") as fh:
        s = [{k: v for k, v in r.items() if k != "page_texts"} for r in results]
        json.dump(s, fh, ensure_ascii=False, indent=1)
    print("done ->", OUTDIR)

if __name__ == "__main__":
    main()
