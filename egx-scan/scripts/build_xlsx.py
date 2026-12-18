#!/usr/bin/env python3
"""Build the scan result workbook.

Usage: python build_xlsx.py rows.json out.xlsx

rows.json:
{
  "mode": "cross1030" | "close" | "cross3813" | "swing",
  "asof": "free text, e.g. 2026-12-08 (close) / 2026-12-08 11:30",
  "source": "free text, e.g. broker + chart name",
  "rows": [
    {"name_ar": "...", "symbol": "COMI",
     "status": "ACCEPT" | "WATCH" | "REJECT",
     "close": 0.0, "entry": null, "stop": null, "t1": null, "t2": null,
     "dp": 2,                                   # decimals to show (optional)
     "support_main": [lo, hi] | null,  "supports": [[lo, hi], ...],
     "resistance_main": [lo, hi] | null, "resistances": [[lo, hi], ...],
     "trend": "short free Arabic sentence",
     "note": "reason for the decision (optional)"}
  ]
}
Several strategies in one workbook: {"asof": ..., "source": ..., "sheets": [{"mode": ..., "rows": [...]}, ...]}.
Each strategy gets its own sheet and the row numbers run on from one sheet to the next, so a number is never ambiguous.
The status column is written in Arabic (مقبول / مرفوض / متابعة). Rows keep their input order,
so the row number (م) is what the user quotes ("ارسم صفقة رقم 2").
"""
import json
import sys

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

AR = {"ACCEPT": "مقبول", "WATCH": "متابعة", "REJECT": "مرفوض"}
FILL = {"ACCEPT": "C6EFCE", "WATCH": "FFEB9C", "REJECT": "F8CBAD"}
HEAD = ["م", "اسم السهم", "الرمز", "القرار", "السعر الحالي", "سعر الدخول", "وقف الخسارة",
        "الهدف الأول", "الهدف الثاني", "الدعم الرئيسي (من - إلى)", "بقية الدعوم",
        "المقاومة الرئيسية (من - إلى)", "بقية المقاومات", "الاتجاه", "سبب القرار"]
WIDTH = [5, 28, 10, 11, 12, 12, 12, 12, 12, 22, 30, 22, 30, 52, 40]


def zone(z, dp):
    if not z:
        return None
    lo, hi = z
    return f"{lo:.{dp}f}" if abs(hi - lo) < 10 ** (-dp) else f"{lo:.{dp}f} - {hi:.{dp}f}"


def zones(zs, dp):
    out = [zone(z, dp) for z in (zs or [])]
    return " ، ".join(o for o in out if o) or None


MODES = {
    "cross1030": ("تقاطع 10-30 ساعة", "تقاطع EMA 10/30 على الساعة + RSI + ستوكاستك",
                  "الخروج عند نزول 10 تحت 30. الوقف المعروض وقف حماية اختياري 10%، ولا يوجد هدف ربح."),
    "cross3813": ("تقاطع 3-8-13 ساعة", "تقاطع EMA 3/8/13 على الساعة + RSI + ستوكاستك",
                  "الخروج عند نزول 3 تحت 13. الوقف المعروض وقف حماية اختياري 10%، ولا يوجد هدف ربح."),
    "close": ("قوة نهاية الجلسة", "قوة نهاية الجلسة",
              "الشراء من 14:00 وقبل 14:15، والبيع 10:15 في الجلسة التالية، والوقف 5%."),
    "swing": ("swing يومي", "تداول خلال أيام (swing): اختراق أعلى 55 يوماً",
              "التنفيذ عند فتح الجلسة التالية. الهدف الثاني للعلم فقط والقرار بشأنه للمتداول."),
}


def write_sheet(ws, part, data, first):
    ws.sheet_view.rightToLeft = True
    arial = "Arial"
    thin = Side(style="thin", color="BFBFBF")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    tab, title, how = MODES[part["mode"]]
    ws.title = tab
    ws["A1"] = f"نتائج السكان - {title}"
    ws["A1"].font = Font(name=arial, size=13, bold=True)
    ws["A2"] = f"وقت البيانات: {part.get('asof') or data.get('asof', '')}   |   المصدر: {part.get('source') or data.get('source', '')}"
    ws["A2"].font = Font(name=arial, size=10, color="595959")
    ws["A3"] = ("مقبول: تتحقق شروط الدخول الآن   |   متابعة: قريب من الشروط أو فات وقت دخوله   |   مرفوض: لا تتحقق الشروط. "
                + how + " هذه نتائج قواعد آلية وليست توصية استثمارية، والتكاليف غير محسوبة.")
    ws["A3"].font = Font(name=arial, size=9, color="595959")

    hr = 5
    for c, h in enumerate(HEAD, 1):
        cell = ws.cell(row=hr, column=c, value=h)
        cell.font = Font(name=arial, bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", start_color="1F4E78")
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = border
    ws.row_dimensions[hr].height = 32

    for i, r in enumerate(part["rows"], 1):
        dp = r.get("dp") or (2 if (r.get("close") or 1) >= 1 else 3)
        row = hr + i
        vals = [first + i - 1, r.get("name_ar"), r.get("symbol"), AR.get(r["status"], r["status"]),
                r.get("close"), r.get("entry"), r.get("stop"), r.get("t1"), r.get("t2"),
                zone(r.get("support_main"), dp), zones(r.get("supports"), dp),
                zone(r.get("resistance_main"), dp), zones(r.get("resistances"), dp),
                r.get("trend"), r.get("note")]
        for c, v in enumerate(vals, 1):
            cell = ws.cell(row=row, column=c, value=v)
            cell.font = Font(name=arial, size=10, bold=(c == 4))
            cell.border = border
            cell.alignment = Alignment(horizontal="center" if c <= 9 else "right", vertical="center", wrap_text=True)
            if 5 <= c <= 9 and isinstance(v, (int, float)):
                cell.number_format = "0." + "0" * dp
        ws.cell(row=row, column=4).fill = PatternFill("solid", start_color=FILL.get(r["status"], "FFFFFF"))
        ws.row_dimensions[row].height = 48

    for c, w in enumerate(WIDTH, 1):
        ws.column_dimensions[get_column_letter(c)].width = w
    ws.freeze_panes = ws.cell(row=hr + 1, column=4)
    ws.auto_filter.ref = f"A{hr}:{get_column_letter(len(HEAD))}{hr + len(part['rows'])}"


def main(src, dst):
    with open(src, encoding="utf-8") as f:
        data = json.load(f)
    parts = data.get("sheets") or [data]
    wb = Workbook()
    wb.remove(wb.active)
    n = 0
    for part in parts:
        if part.get("mode") not in MODES:
            sys.exit(f"unknown mode: {part.get('mode')!r}, expected one of {', '.join(MODES)}")
        write_sheet(wb.create_sheet(), part, data, n + 1)
        n += len(part["rows"])
    wb.save(dst)
    print("saved", dst, n, "rows in", len(parts), "sheet(s)")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
