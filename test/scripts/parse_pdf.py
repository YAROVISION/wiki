import os
import sys
import json
import subprocess
import re
import numpy as np
from PIL import Image
import pypdf

PDF_PATH = "spec/604b088bee233884660184.pdf"
OCR_BIN = "scripts/ocr_worker"
TMP_DIR = "/tmp/nads_parse"

os.makedirs(TMP_DIR, exist_ok=True)

def detect_underline(im_gray, vx, vy, vw, vh):
    w, h = im_gray.size
    top_px = int((1.0 - (vy + vh)) * h)
    bottom_px = int((1.0 - vy) * h)
    left_px = int(vx * w)
    right_px = int((vx + vw) * w)
    
    sub = im_gray.crop((left_px, top_px, right_px, bottom_px + 20))
    arr = np.array(sub)
    if arr.size == 0:
        return 0.0
    
    binary = (arr < 130).astype(int)
    lower_half = binary[int(arr.shape[0] * 0.4):]
    if len(lower_half) == 0:
        return 0.0
    
    max_run_ratio = 0.0
    for row in lower_half:
        runs = []
        cur = 0
        for val in row:
            if val == 1:
                cur += 1
            else:
                if cur > 0:
                    runs.append(cur)
                    cur = 0
        if cur > 0:
            runs.append(cur)
        longest = max(runs) if runs else 0
        ratio = longest / len(row) if len(row) > 0 else 0
        if ratio > max_run_ratio:
            max_run_ratio = ratio
            
    return float(max_run_ratio)

def run_ocr(image_path):
    res = subprocess.run([OCR_BIN, image_path], capture_output=True, text=True)
    if res.returncode != 0:
        print(f"OCR error on {image_path}: {res.stderr}", file=sys.stderr)
        return []
    try:
        return json.loads(res.stdout.strip())
    except Exception as e:
        print(f"JSON parse error: {e}", file=sys.stderr)
        return []

OPT_REGEX = re.compile(r"^([АБВГҐабвгґABVGabvg]|[1-4])\s*[).]\s*(.*)$")
Q_NUM_REGEX = re.compile(r"^(\d+)\.\s+(.*)$")

def get_section_for_page(p_idx):
    # p_idx is 0-indexed page in PDF (Page 1 in PDF is p_idx=0, Page 2 is p_idx=1)
    if p_idx < 31:
        return "I. Питання на перевірку знання Конституції України"
    elif p_idx < 57:
        return "II. Питання на перевірку знання Закону України «Про державну службу»"
    elif p_idx < 84:
        return "III. Питання на перевірку знання Закону України «Про запобігання корупції»"
    else:
        return "IV. Питання на перевірку знання спеціального законодавства"

def finalize_question(q, global_id):
    scores = [opt["score"] for opt in q["options"]]
    best_idx = int(np.argmax(scores)) if scores else 0
    clean_options = [opt["text"].strip() for opt in q["options"]]
    return {
        "id": global_id,
        "number_in_section": q["id"],
        "section": q["section"],
        "question": q["question"].strip(),
        "options": clean_options,
        "correct_index": best_idx,
        "scores": [round(s, 3) for s in scores]
    }

def main():
    max_pages = int(sys.argv[1]) if len(sys.argv) > 1 else None
    reader = pypdf.PdfReader(PDF_PATH)
    total_pages = len(reader.pages)
    limit = min(total_pages, max_pages) if max_pages else total_pages
    
    print(f"Processing pages 1 to {limit} from {PDF_PATH}...")
    
    all_questions = []
    current_q = None
    current_section = get_section_for_page(1)
    
    for p_idx in range(1, limit):
        page_sec = get_section_for_page(p_idx)
        if page_sec != current_section:
            if current_q and len(current_q["options"]) >= 2:
                all_questions.append(finalize_question(current_q, len(all_questions) + 1))
                current_q = None
            current_section = page_sec
            print(f"Switched to: {current_section} on page {p_idx + 1}")
        
        img_path = os.path.join(TMP_DIR, f"page_{p_idx}.png")
        if not os.path.exists(img_path):
            page = reader.pages[p_idx]
            if not page.images:
                continue
            img_obj = page.images[0]
            tmp_raw = os.path.join(TMP_DIR, f"page_{p_idx}_raw")
            with open(tmp_raw, "wb") as f:
                f.write(img_obj.data)
            im = Image.open(tmp_raw)
            im.save(img_path)
            
        im_gray = Image.open(img_path).convert("L")
        items = run_ocr(img_path)
        items.sort(key=lambda item: -item["y"])
        
        for item in items:
            text = item["text"].strip()
            if not text:
                continue
            
            # Skip page headers / footers and section titles
            if any(skip in text for skip in ["ЗАТВЕРДЖЕНО", "ПЕРЕЛІК ТЕСТОВИХ ПИТАНЬ", "на знання законодавства", "відповідей", "№ 178", "№ 30-2", "Питання на перевірку знання"]):
                continue
            if re.match(r"^\d+\s*з\s*\d+$", text) or (text.isdigit() and len(text) <= 3 and not current_q):
                continue
                
            q_match = Q_NUM_REGEX.match(text)
            opt_match = OPT_REGEX.match(text)
            
            # New question check
            if q_match:
                q_num = int(q_match.group(1))
                is_new = False
                if not current_q:
                    is_new = True
                elif q_num == 1:
                    is_new = True
                elif q_num == current_q["id"] + 1 or (q_num > current_q["id"] and q_num - current_q["id"] <= 5):
                    is_new = True
                    
                if is_new:
                    if current_q and len(current_q["options"]) >= 2:
                        all_questions.append(finalize_question(current_q, len(all_questions) + 1))
                    
                    q_text = q_match.group(2).strip()
                    current_q = {
                        "id": q_num,
                        "section": current_section,
                        "question": q_text,
                        "options": []
                    }
                    continue
            
            # Option check
            if opt_match and current_q:
                lbl = opt_match.group(1).replace(")", "").upper()
                opt_text = opt_match.group(2).strip()
                if lbl in ["1", "4"] and len(current_q["options"]) == 3:
                    lbl = "Г"
                
                score = detect_underline(im_gray, item["x"], item["y"], item["w"], item["h"])
                current_q["options"].append({
                    "label": lbl,
                    "text": opt_text,
                    "score": score
                })
                continue
            
            # Continuation text
            if current_q:
                if current_q["options"]:
                    last_opt = current_q["options"][-1]
                    last_opt["text"] += " " + text
                    c_score = detect_underline(im_gray, item["x"], item["y"], item["w"], item["h"])
                    if c_score > last_opt["score"]:
                        last_opt["score"] = c_score
                else:
                    current_q["question"] += " " + text
        
        if p_idx % 15 == 0 or p_idx == limit - 1:
            print(f"Page {p_idx + 1}/{limit} parsed. Total questions: {len(all_questions)}")
    
    if current_q and len(current_q["options"]) >= 2:
        all_questions.append(finalize_question(current_q, len(all_questions) + 1))
        
    out_file = "data/questions.json"
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(all_questions, f, ensure_ascii=False, indent=2)
        
    print(f"\nSUCCESS: Parsed {len(all_questions)} questions into {out_file} across all 4 sections!")

if __name__ == "__main__":
    main()
