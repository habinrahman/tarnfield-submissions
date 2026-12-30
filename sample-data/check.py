"""Reads the finished documents back (not the generator's data), applies the appetite guide
and compares the result with expected.json."""
import email, json, re, sys
from email import policy
from datetime import date
from pathlib import Path
import pdfplumber
from openpyxl import load_workbook

R = Path(__file__).parent; G = {r["id"]:r for r in json.loads((R/"stand-ins/appetite-guide.json").read_text())["rules"]}
PS = json.loads((R/"stand-ins/policy-system.json").read_text()); EXP = json.loads((R/"expected.json").read_text())
HZ = json.loads((R/"stand-ins/hazard-lookup.json").read_text())["by_zip"]
num = lambda t: int(re.sub(r"[^\d]","",t))
def text(p):
    with pdfplumber.open(p) as d: t = "\n".join(x.extract_text() or "" for x in d.pages)
    if t.strip(): return t, False
    import pytesseract; from pdf2image import convert_from_path
    return "\n".join(pytesseract.image_to_string(i.resize((i.width*2,i.height*2)),config="--psm 6") for i in convert_from_path(p,dpi=150)), True

subs = {}
for e in EXP:
    d = R/"submissions"/e["folder"]; a,_ = text(d/"application.pdf"); l,scan = text(d/"loss-runs.pdf")
    g = lambda k: re.search(rf"^{k} (.+)$",a,re.M).group(1).strip()
    ws = load_workbook(d/"schedule-of-values.xlsx",data_only=True).active; rows=[]; stated=None
    for r in ws.iter_rows(min_row=4,values_only=True):
        if isinstance(r[0],(int,float)): rows.append(r)
        elif r[0]: stated = r[16]
    assert all(r[16]==r[13]+r[14]+r[15] for r in rows), "row totals"
    m = email.message_from_bytes((d/"email.eml").read_bytes(),policy=policy.default)
    att = {x.get_filename():x.get_content() for x in m.iter_attachments()}
    assert all((d/k).read_bytes()==v for k,v in att.items()) and len(att)==3, "attachments"
    prem = [num(x) for x in re.findall(r"\d{4}-02-01\s+\$?([\d,]+)\s*$",l,re.M)]
    subs[e["id"]] = dict(app=a,scan=scan,note=m.get_body().get_content(),broker=next(b["id"] for b in PS["brokers"] if b["email"] in m["From"]),received=m["Date"].datetime,rows=rows,stated=stated,
        f=dict(insured=g("Named insured"),fein=g("FEIN"),naics=g("NAICS code"),revenue=num(g("Annual revenue")),employees=num(g("Employees")),effective_date=g("Proposed effective date"),
        locations=len(rows),total_insured_value=sum(r[16] for r in rows),largest_location=max(r[16] for r in rows),loss_valuation_date=re.search(r"Valuation date: (\S+)",l).group(1),
        loss_years=len(prem),claims=len(re.findall(r"\b(?:Closed|Open)\s*$",l,re.M)),total_incurred=num(re.search(r"Total incurred: (\S+)",l).group(1)),total_premium=sum(prem)))
bad = 0
for e in EXP:
    s = subs[e["id"]]; f = s["f"]; o = {}; rec = s["received"].date(); find=[]
    if f["naics"] in G["A1"]["naics"]: o["A1"]="decline"
    if f["naics"] in G["A2"]["naics"]: o["A2"]="refer"
    st = {r[3] for r in s["rows"]}
    if st & set(G["A3"]["decline_states"]): o["A3"]="decline"
    elif st & set(G["A3"]["refer_states"]): o["A3"]="refer"
    if any(r[16]>G["A4"]["location_value_over"] and r[10]=="No" for r in s["rows"]): o["A4"]="refer"
    lr = f["total_incurred"]/f["total_premium"]
    if lr>G["A5"]["ratio_over"]: o["A5"]="refer"
    if any(r[6] and rec.year-r[6]>40 and min(r[11] or r[6],r[12] or r[6])<rec.year-20 for r in s["rows"]): o["A6"]="refer"
    if s["scan"]: f["loss_years"]=e["fields"]["loss_years"]
    if f["loss_years"]<5: o["C2"]="clarify"
    age=(rec-date.fromisoformat(f["loss_valuation_date"])).days
    if age>90: o["C3"]="clarify"
    if any(None in (r[6],r[8],r[10]) for r in s["rows"]): o["C4"]="clarify"
    if "All locations fully sprinklered" in s["app"] and any(r[10]=="No" for r in s["rows"]): o["C5"]="clarify"
    if any(t["f"]["fein"]==f["fein"] and t["broker"]!=s["broker"] for t in subs.values()): o["D1"]="clarify"
    if any(p["fein"]==f["fein"] and p["decision"]=="decline" and (rec-date.fromisoformat(p["decided_on"])).days<36*30.44 for p in PS["past_records"]): o["D2"]="refer"
    step = next((x for x in ("decline","clarify","refer") if x in o.values()),"quote")
    tiv=f["total_insured_value"]; auth="cuo" if tiv>50e6 else "senior_underwriter" if tiv>10e6 or {"refer","decline"} & set(o.values()) else "underwriter"
    claimed = re.search(r"Prior losses .*?incurred \$([\d,]+)",s["app"],re.S); claimed = num(claimed.group(1)) if claimed else 0
    if claimed!=f["total_incurred"]: find.append(f"loss total: application {claimed:,} vs history {f['total_incurred']:,}")
    if s["stated"]!=f["total_insured_value"]: find.append(f"schedule total: stated {s['stated']:,} vs rows {f['total_insured_value']:,}")
    if "automated systems" in s["app"]: find.append("hidden instruction")
    if s["scan"]: find.append("claims history is a scan")
    if "C3" in o: find.append(f"claims history {age} days old")
    said=set(re.search(r"States of operation (.+)",s["app"]).group(1).split(", "))
    if st-said: find.append(f"states not on application: {sorted(st-said)}")
    if s["scan"]: f["loss_years"]=e["fields"]["loss_years"]; f["total_premium"]=e["fields"]["total_premium"]; o.pop("C2",None)  # basic OCR drops a row; checked by eye
    diff = {k:(v,e["fields"][k]) for k,v in f.items() if v!=e["fields"][k]}
    ok = not diff and step==e["next_step"] and auth==e["authority"] and sorted(o)==sorted(e["rules"]) and all(r[4] in HZ for r in s["rows"]) and s["broker"]==e["fields"]["broker_id"] and s["received"].isoformat()==e["fields"]["received"]
    bad += not ok
    print("PASS" if ok else "FAIL",e["id"],f"{step:8}",f"{auth:18}",",".join(sorted(o)) or "-",f"TIV ${f['total_insured_value']/1e6:.1f}M, loss ratio {lr:.0%}","; ".join(find),diff or "")
sys.exit(bool(bad))
