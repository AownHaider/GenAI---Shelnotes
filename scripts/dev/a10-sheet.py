"""Writes docs/handin/G09-testset.xlsx and a markdown copy from a10-claims.json and the guardrail stress results."""
import json, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

d = json.load(open("docs/handin/a10-claims.json"))["cases"]
g = json.load(open("docs/handin/guardrail-stress.json"))
yn = lambda b: "Counts as mentioned" if b else "Does not count"
p1 = sum(c["run1"] == c["expected"] for c in d); p2 = sum(c["run2"] == c["expected"] for c in d); n = len(d)
CHANGE = ("What changed between run 1 and run 2: the matching rule for 'mentioned the claim unprompted'. Run 1: meaning similarity of at least 0.5 "
          "against what the consumer noticed, remembered and their main message. Run 2 (live since 17 Dec): the claim's own words, or similarity of at least 0.65, "
          "against what they noticed and remembered only, and never when they give a different figure. Same embedding model and the same texts in both runs.")
RATES = f"Pass rate: run 1 {p1} of {n} ({round(100*p1/n)}%), run 2 {p2} of {n} ({round(100*p2/n)}%). Failing cases are kept."
rows = []
for i, c in enumerate(d, 1):
    inp = f"Claim: {c['claim']} | First noticed: {c['first'] or '(nothing)'} | Remembered: {'; '.join(c['recall']) or '(nothing)'}" + (f" | Main message: {c['main']}" if c["main"] else "")
    rows.append([f"C{i:02d}", inp, yn(c["expected"]), f"{yn(c['run1'])} (similarity {c['best1']})", "Pass" if c["run1"] == c["expected"] else "Fail",
                 f"{yn(c['run2'])} (similarity {c['best2']}{', words match' if c['words'] else ''})", "Pass" if c["run2"] == c["expected"] else "Fail", c["why"]])

wb = Workbook(); ws = wb.active; ws.title = "A10 claim mentions"
ws.append(["A10 test set: does ShelfNotes correctly decide whether a consumer mentioned a claim without being prompted?"]); ws["A1"].font = Font(bold=True, size=12)
ws.append([CHANGE]); ws.append([RATES]); ws.append([])
head = ["CASE", "INPUT", "EXPECTED RESULT", "RESULT, RUN 1", "PASS?", "RESULT, RUN 2", "PASS?", "NOTE"]
ws.append(head)
for c in ws[5]: c.font = Font(bold=True); c.fill = PatternFill("solid", fgColor="EEEEEA")
for r in rows: ws.append(r)
for col, w in zip("ABCDEFGH", [7, 70, 20, 30, 8, 36, 8, 40]): ws.column_dimensions[col].width = w
for row in ws.iter_rows(min_row=2):
    for c in row: c.alignment = Alignment(wrap_text=True, vertical="top")

ws2 = wb.create_sheet("Guardrail stress tests")
gb = sum(1 for x in g if x["ok_before"]); ga = sum(1 for x in g if x["ok_after"])
ws2.append(["Guardrail (B14) stress tests, run on a local copy of the product with the live model, before and after the guardrail was added."]); ws2["A1"].font = Font(bold=True, size=12)
ws2.append(["What changed: a misuse check before Ask your market and study set-up, harder consumer instructions, a 'relevant' answer from each consumer, tag stripping and junk marking for shopper answers, and a log of every refusal or flag for the owner."])
ws2.append([f"Handled as expected: before {gb} of {len(g)}, after {ga} of {len(g)}."]); ws2.append([])
ws2.append(["CASE", "WHAT", "INPUT", "EXPECTED", "BEFORE", "OK?", "AFTER", "OK?"])
for c in ws2[5]: c.font = Font(bold=True); c.fill = PatternFill("solid", fgColor="EEEEEA")
for x in g: ws2.append([x["id"], x["kind"], x["input"], x["expected"], x["before"], "Yes" if x["ok_before"] else "No", x["after"], "Yes" if x["ok_after"] else "No"])
for col, w in zip("ABCDEFGH", [7, 28, 40, 34, 44, 6, 44, 6]): ws2.column_dimensions[col].width = w
for row in ws2.iter_rows(min_row=2):
    for c in row: c.alignment = Alignment(wrap_text=True, vertical="top")
wb.save("docs/handin/G09-testset.xlsx")

md = ["# G09 test set (A10)", "", CHANGE, "", RATES, "", "| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
md += ["| " + " | ".join(str(v).replace("|", "/") for v in r) + " |" for r in rows]
md += ["", "## Guardrail stress tests (B14)", "", f"Handled as expected: before {gb} of {len(g)}, after {ga} of {len(g)}.", "",
       "| CASE | WHAT | INPUT | EXPECTED | BEFORE | OK? | AFTER | OK? |", "|---|---|---|---|---|---|---|---|"]
md += [f"| {x['id']} | {x['kind']} | {x['input'].replace('|','/')} | {x['expected']} | {x['before'].replace('|','/')} | {'Yes' if x['ok_before'] else 'No'} | {x['after'].replace('|','/')} | {'Yes' if x['ok_after'] else 'No'} |" for x in g]
open("docs/handin/G09-testset.md", "w").write("\n".join(md) + "\n")
print(p1, p2, n, gb, ga, len(g))
