#!/usr/bin/env python3
"""หมูหยอง daily signal scanner.

Uses the same B/S rules as the TradingView indicator (moo-yong-auto-chart.pine v1.6),
on daily bars from Yahoo Finance, and writes docs/signals.json for the morning report.

B (all must hold, on a closed bar):
  (MACD crosses above signal OR RSI crosses above 50) and 50 < RSI < 70
  and close > EMA200 (EMA50 if EMA200 not ready) and ADX >= 20
  and volume > SMA20(volume) (skipped when no volume) and close > open
S (any one, on a closed bar):
  (MACD crosses below signal OR RSI crosses below 50) and RSI < 50 and close < EMA50 and close < open
  OR close crosses below EMA200
  OR close < stop of the last B (stop = B close - 1.5 x ATR14)
Signals alternate B -> S -> B (same as the Pine `lastSig` logic).
"""
import json
import math
import os
import re
import subprocess
import tempfile
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta

BKK = timezone(timedelta(hours=7))

TH = """ADVANC AOT AWC BANPU BBL BCP BCH BDMS BEM BH BJC BTS CBG CCET CENTEL COM7 CPALL CPAXT CPF CPN
CRC DELTA EGCO GPSC GULF HMPRO IVL KBANK KCE KTB KTC LH MINT MTC OR OSP PTT PTTEP PTTGC RATCH SCB
SCC SCGP TCAP TISCO TLI TOP TRUE TTB WHA BA BLA CK DOHOME ERW GLOBAL HANA ICHI JMART JMT KKP
M PLANB QH RBF SAWAD SIRI SPALI STA STGT TIDLOR TQM TU VGI SPRC AP AMATA BAM CHG""".split()
US = "SPY QQQ IWM DIA NVDA MSFT AAPL GOOGL AMZN META AVGO TSLA AMD MU TSM BRK-B JPM LLY NFLX COST V MA XOM UNH PLTR ORCL".split()
OTHER = {
    "^SET.BK": "SET Index", "GC=F": "ทองคำ (Gold futures)", "GLD": "GLD (ETF ทอง)",
    "BTC-USD": "Bitcoin", "ETH-USD": "Ethereum", "SOL-USD": "Solana", "XRP-USD": "XRP",
    "EWT": "ETF ไต้หวัน", "EWY": "ETF เกาหลี", "EWJ": "ETF ญี่ปุ่น", "VGK": "ETF ยุโรป",
    "INDA": "ETF อินเดีย", "MCHI": "ETF จีน", "VNM": "ETF เวียดนาม", "TLT": "ETF บอนด์สหรัฐยาว",
}

EMA_F, EMA_S, RSI_LEN, ADX_LEN, ATR_LEN, VOL_LEN = 50, 200, 14, 14, 14, 20
ADX_MIN, ATR_MULT = 20.0, 1.5


def fetch(sym):
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/"
           + urllib.parse.quote(sym) + "?range=3y&interval=1d&includePrePost=false")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                data = json.load(r)
            res = data["chart"]["result"][0]
            q = res["indicators"]["quote"][0]
            rows = []
            for i, t in enumerate(res.get("timestamp") or []):
                o, h, l, c, v = (q[k][i] for k in ("open", "high", "low", "close", "volume"))
                if None in (o, h, l, c):
                    continue
                rows.append((t, o, h, l, c, v or 0))
            return rows, res.get("meta", {})
        except Exception as e:  # noqa: BLE001
            err = e
            time.sleep(1 + attempt)
    raise err


def ema(xs, n):
    out, k, prev = [math.nan] * len(xs), 2 / (n + 1), None
    for i, x in enumerate(xs):
        if prev is None:
            if i + 1 >= n:
                prev = sum(xs[i + 1 - n:i + 1]) / n
                out[i] = prev
        else:
            prev = x * k + prev * (1 - k)
            out[i] = prev
    return out


def rma(xs, n):
    out, prev, buf = [math.nan] * len(xs), None, []
    for i, x in enumerate(xs):
        if math.isnan(x):
            continue
        if prev is None:
            buf.append(x)
            if len(buf) == n:
                prev = sum(buf) / n
                out[i] = prev
        else:
            prev = (prev * (n - 1) + x) / n
            out[i] = prev
    return out


def sma(xs, n):
    return [sum(xs[i + 1 - n:i + 1]) / n if i + 1 >= n else math.nan for i in range(len(xs))]


def indicators(rows):
    o = [r[1] for r in rows]; h = [r[2] for r in rows]; l = [r[3] for r in rows]
    c = [r[4] for r in rows]; v = [r[5] for r in rows]
    n = len(c)
    ef, es = ema(c, EMA_F), ema(c, EMA_S)
    gain = [math.nan] + [max(c[i] - c[i - 1], 0) for i in range(1, n)]
    loss = [math.nan] + [max(c[i - 1] - c[i], 0) for i in range(1, n)]
    ag, al = rma(gain, RSI_LEN), rma(loss, RSI_LEN)
    rsi = [100 - 100 / (1 + ag[i] / al[i]) if al[i] and not math.isnan(al[i]) else (100.0 if al[i] == 0 else math.nan) for i in range(n)]
    m12, m26 = ema(c, 12), ema(c, 26)
    macd = [m12[i] - m26[i] for i in range(n)]
    first = next((i for i, x in enumerate(macd) if not math.isnan(x)), n)
    sig_part = ema(macd[first:], 9)
    sig = [math.nan] * first + sig_part
    tr = [h[0] - l[0]] + [max(h[i] - l[i], abs(h[i] - c[i - 1]), abs(l[i] - c[i - 1])) for i in range(1, n)]
    atr = rma(tr, ATR_LEN)
    up = [math.nan] + [h[i] - h[i - 1] for i in range(1, n)]
    dn = [math.nan] + [l[i - 1] - l[i] for i in range(1, n)]
    pdm = [math.nan] + [up[i] if up[i] > dn[i] and up[i] > 0 else 0 for i in range(1, n)]
    mdm = [math.nan] + [dn[i] if dn[i] > up[i] and dn[i] > 0 else 0 for i in range(1, n)]
    trr = rma([math.nan] + tr[1:], ADX_LEN)
    pdi = [100 * a / t if t else math.nan for a, t in zip(rma(pdm, ADX_LEN), trr)]
    mdi = [100 * a / t if t else math.nan for a, t in zip(rma(mdm, ADX_LEN), trr)]
    dx = [abs(p - m) / (p + m) * 100 if (p + m) else 0 for p, m in zip(pdi, mdi)]
    adx = rma(dx, ADX_LEN)
    vavg = sma(v, VOL_LEN)
    return dict(o=o, h=h, l=l, c=c, v=v, ef=ef, es=es, rsi=rsi, macd=macd, sig=sig, atr=atr,
                pdi=pdi, mdi=mdi, adx=adx, vavg=vavg)


def cross_over(a, b, i):
    return a[i] > b[i] and a[i - 1] <= b[i - 1]


def cross_under(a, b, i):
    return a[i] < b[i] and a[i - 1] >= b[i - 1]


def scan(rows):
    d = indicators(rows)
    c, o, n = d["c"], d["o"], len(rows)
    fifty = [50.0] * n
    last_sig, stop, events = 0, math.nan, []
    for i in range(1, n):
        vals = [d[k][i] for k in ("rsi", "macd", "sig", "adx", "ef")] + [d[k][i - 1] for k in ("rsi", "macd", "sig")]
        if any(math.isnan(x) for x in vals):
            continue
        long_ref = d["es"][i] if not math.isnan(d["es"][i]) else d["ef"][i]
        has_vol = d["v"][i] > 0 and not math.isnan(d["vavg"][i]) and d["vavg"][i] > 0
        vol_ok = (not has_vol) or d["v"][i] > d["vavg"][i]
        rsi = d["rsi"][i]
        macd_up, macd_dn = cross_over(d["macd"], d["sig"], i), cross_under(d["macd"], d["sig"], i)
        rsi_up, rsi_dn = cross_over(d["rsi"], fifty, i), cross_under(d["rsi"], fifty, i)
        brk_es = (not math.isnan(d["es"][i - 1])) and cross_under(c, d["es"], i)
        stop_hit = last_sig == 1 and not math.isnan(stop) and c[i] < stop
        buy = (macd_up or rsi_up) and 50 < rsi < 70 and c[i] > long_ref and d["adx"][i] >= ADX_MIN and vol_ok and c[i] > o[i]
        sell = ((macd_dn or rsi_dn) and rsi < 50 and c[i] < d["ef"][i] and c[i] < o[i]) or brk_es or stop_hit
        if buy and last_sig != 1:
            last_sig, stop = 1, c[i] - ATR_MULT * d["atr"][i]
            events.append((i, "B", "ซื้อ"))
        elif sell and last_sig != -1:
            why = "หลุดจุดตัดขาดทุน" if stop_hit else ("หลุด EMA200" if brk_es else "โมเมนตัมหักลง+หลุด EMA50")
            last_sig, stop = -1, math.nan
            events.append((i, "S", why))
    return d, events


def r(x, nd=2):
    return None if x is None or (isinstance(x, float) and math.isnan(x)) else round(x, nd)


def run_moo(bars_by_sym, sense_path=None):
    """Run docs/moo-core.js (same code as chart.html + LINE bot) through node."""
    tmp = tempfile.mkdtemp()
    fin, fout = os.path.join(tmp, "in.json"), os.path.join(tmp, "out.json")
    with open(fin, "w", encoding="utf-8") as f:
        json.dump(bars_by_sym, f)
    try:
        subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "moo_batch.js"), fin, fout] + ([os.path.abspath(sense_path)] if sense_path else []), check=True, timeout=300)
        with open(fout, encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:  # noqa: BLE001
        print("moo-core failed:", e)
        return {}


def compute_sense(out, moo_in, now):
    """🧭 Sense ตลาด (ผู้ใช้เลือก 19 ธ.ค. 2569): วัดบรรยากาศตลาดเป็นตัวเลข คำนวณที่นี่ที่เดียว
    แล้วทุกช่องทาง (signals.json, chart.html, บอท LINE, เว็บสมาชิก) อ่าน docs/sense.json ไฟล์เดียวกัน
    - ความกว้างตลาด (มาร์คส์ ลูกตุ้มโลภ/กลัว): % หุ้นในกลุ่มที่ปิดเหนือ EMA50 + RSI เฉลี่ย
    - วันขายหนัก (โอนีล distribution day): วันที่ตลาดลง ≥0.2% พร้อมวอลุ่มมากกว่าวันก่อน ใน 25 วันทำการ
      (หมดอายุถ้าตลาดปิดสูงกว่าวันนั้น ≥5% ภายหลัง)
      สหรัฐใช้ SPY; ไทยใช้ค่าเฉลี่ยหุ้นไทยทั้งกลุ่ม (Yahoo ไม่มีข้อมูล ^SET.BK) วอลุ่มเทียบค่าเฉลี่ย 20 วันของแต่ละตัว
    ไฟ: 🔴 ความกว้าง <30% หรือ >85% พร้อม RSI เฉลี่ย >65 (ร้อนจัด) หรือวันขายหนัก ≥6 • 🟡 <40% หรือ >75% หรือ ≥4 • 🟢 นอกนั้น"""
    def group(members, name, idx_sym=None):
        items = [x for x in out if x["yahoo"] in members and x.get("ema50") is not None]
        if len(items) < 5:
            return None
        breadth = round(100 * sum(1 for x in items if x["close"] > x["ema50"]) / len(items))
        rsis = [x["rsi"] for x in items if x.get("rsi") is not None]
        rsi_avg = round(sum(rsis) / len(rsis), 1) if rsis else None
        if idx_sym and idx_sym in moo_in:
            b = moo_in[idx_sym][-27:]
            series = [(b[i]["c"] / b[i - 1]["c"] - 1, b[i]["v"] or 0, b[i - 1]["v"] or 0) for i in range(1, len(b))]
        else:   # ดัชนีเฉลี่ยเท่ากันทุกตัว วอลุ่มแต่ละตัวหารค่าเฉลี่ย 20 วันของมันก่อนรวม
            by_date = {}
            for x in items:
                bars = moo_in.get(x["yahoo"]) or []
                if len(bars) < 50:
                    continue
                for i in range(len(bars) - 26, len(bars)):
                    v20 = sum(bb["v"] or 0 for bb in bars[i - 20:i]) / 20
                    if bars[i - 1]["c"] and v20 > 0:
                        e = by_date.setdefault(bars[i]["d"], [0.0, 0.0, 0])
                        e[0] += bars[i]["c"] / bars[i - 1]["c"] - 1
                        e[1] += (bars[i]["v"] or 0) / v20
                        e[2] += 1
            ds = sorted(d for d, e in by_date.items() if e[2] >= len(items) * 0.6)[-26:]
            agg = [(by_date[d][0] / by_date[d][2], by_date[d][1] / by_date[d][2]) for d in ds]
            series = [(agg[i][0], agg[i][1], agg[i - 1][1]) for i in range(1, len(agg))]
        # วันขายหนักหมดอายุเมื่อดัชนีปิดสูงกว่าวันนั้น ≥5% ภายหลัง (กฎโอนีล)
        win, lv, x = series[-25:], [], 1.0
        for ret, _, _ in win:
            x *= 1 + ret
            lv.append(x)
        dist = sum(1 for k, (ret, v, pv) in enumerate(win) if ret <= -0.002 and v > pv and not any(z >= lv[k] * 1.05 for z in lv[k + 1:]))
        hot = breadth > 85 and (rsi_avg or 0) > 65
        light = "red" if breadth < 30 or hot or dist >= 6 else "yellow" if breadth < 40 or breadth > 75 or dist >= 4 else "green"
        mood = "ร้อนจัด คนโลภ" if hot else "ร้อน" if breadth > 75 else "เย็น คนกลัว" if breadth < 30 else "ค่อนข้างเย็น" if breadth < 40 else "ปกติ"
        txt = f"{name}: หุ้นเหนือ EMA50 {breadth}% ({mood}) • วันขายหนัก {dist}/25 วัน" + (" (สถาบันเริ่มขายของ)" if dist >= 6 else "")
        return {"light": light, "breadth_pct": breadth, "rsi_avg": rsi_avg, "dist_days": dist, "n": len(items), "txt": txt}
    th = group({s + ".BK" for s in TH}, "หุ้นไทย")
    us = group(set(US), "หุ้นสหรัฐ", "SPY")
    return {"generated_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "date": now.astimezone(BKK).strftime("%Y-%m-%d"),
            "rule": "ใช้ได้แค่ลดคำแนะนำ: ไฟแดง ซื้อ→ทยอยซื้อ สัดส่วน ≤5%; ราคาวิ่ง >3×ATR ใน 5 วัน ซื้อ→ทยอยซื้อ (คำนวณใน docs/moo-core.js)",
            "th": th, "us": us}


def main():
    now = datetime.now(timezone.utc)
    universe = [(s + ".BK", s, "หุ้นไทย") for s in TH] + [(s, s, "หุ้นสหรัฐ/ETF") for s in US] + \
               [(s, name, "อื่นๆ") for s, name in OTHER.items()]
    out, fails, moo_in, dates_by = [], [], {}, {}
    for ysym, name, group in universe:
        try:
            rows, meta = fetch(ysym)
        except Exception as e:  # noqa: BLE001
            fails.append(f"{ysym}: {e}")
            continue
        # drop a bar whose session is still open (same rule as relay ohlc_ "live" + moo-core):
        # every channel judges on the last CLOSED daily bar
        reg = (meta.get("currentTradingPeriod") or {}).get("regular") or {}
        if rows and reg.get("end") and rows[-1][0] >= reg.get("start", 0) and now.timestamp() < reg["end"]:
            rows = rows[:-1]
        elif ysym.endswith("-USD") and rows and datetime.fromtimestamp(rows[-1][0], timezone.utc).date() == now.date():
            rows = rows[:-1]  # crypto fallback when meta has no trading period
        if len(rows) < 60:
            fails.append(f"{ysym}: only {len(rows)} bars")
            continue
        d, events = scan(rows)
        i = len(rows) - 1
        tz = timezone(timedelta(seconds=meta.get("gmtoffset", 0)))
        dates = [datetime.fromtimestamp(t[0], tz).strftime("%Y-%m-%d") for t in rows]
        byd = {}  # one bar per date, later bar wins (same as relay ohlc_)
        for dt, t in zip(dates, rows):
            byd[dt] = {"t": dt, "d": dt, "o": t[1], "h": t[2], "l": t[3], "c": t[4], "v": t[5]}
        moo_in[ysym] = list(byd.values())
        dates_by[ysym] = list(byd.keys())
        last_ev = events[-1] if events else None
        c, ef, es, adx = d["c"][i], d["ef"][i], d["es"][i], d["adx"][i]
        hh = max(d["h"][-20:]) > max(d["h"][-40:-20]) and min(d["l"][-20:]) > min(d["l"][-40:-20])
        crit = {
            "1_ema": (not math.isnan(es)) and c > ef > es,
            "2_hhhl": hh,
            "3_adx": (not math.isnan(adx)) and adx >= ADX_MIN and d["pdi"][i] > d["mdi"][i],
            "4_vol": d["v"][i] > 0 and not math.isnan(d["vavg"][i]) and sum(d["v"][-5:]) / 5 > d["vavg"][i] and c > d["c"][-6],
        }
        atr = d["atr"][i]
        out.append({
            "symbol": name, "yahoo": ysym, "group": group, "date": dates[i],
            "close": r(c, 4), "chg_pct": r((c / d["c"][i - 1] - 1) * 100),
            "ema50": r(ef, 4), "ema200": r(es, 4), "rsi": r(d["rsi"][i], 1), "adx": r(adx, 1),
            "di_plus": r(d["pdi"][i], 1), "di_minus": r(d["mdi"][i], 1),
            "atr": r(atr, 4), "atr_pct": r(atr / c * 100), "vol_ratio": r(d["v"][i] / d["vavg"][i]) if d["vavg"][i] else None,
            "stop_ref": r(c - ATR_MULT * atr, 4), "criteria": crit, "chart_pass": sum(crit.values()),
            "last_signal": None if not last_ev else {"type": last_ev[1], "why": last_ev[2], "date": dates[last_ev[0]], "bars_ago": i - last_ev[0], "price": r(d["c"][last_ev[0]], 4)},
            "fresh": bool(last_ev and i - last_ev[0] == 0),
        })
        time.sleep(0.25)
    # 🐷 คำแนะนำหลัก = สมองหมูหยองตัวเดียว (docs/moo-core.js) เหมือนหน้า chart.html และบอท LINE
    sense = compute_sense(out, moo_in, now)
    with open("docs/sense.json", "w", encoding="utf-8") as f:
        json.dump(sense, f, ensure_ascii=False, indent=1)
    print("sense:", json.dumps({k: (v or {}).get("txt") for k, v in sense.items() if k in ("th", "us")}, ensure_ascii=False))
    moo = run_moo(moo_in, "docs/sense.json")
    cut = [k for k, m in moo.items() if "🧭" in str(m.get("why", ""))]
    print("sense downgraded:", len(cut), ", ".join(f"{k}→{moo[k].get('act')}" for k in cut))
    for x in out:
        x["moo"] = moo.get(x["yahoo"]) or {"error": "moo-core ไม่ได้รัน"}
        m = x["moo"]  # B/S ของสมองหมูหยองเป็นตัวจริง (ตรงกับหน้า chart.html) ของ scan เดิมเก็บไว้เป็น legacy_signal
        x["legacy_signal"] = x["last_signal"]
        if m.get("last_sig") and m.get("sig_bars_ago") is not None:
            ago = m["sig_bars_ago"]
            x["last_signal"] = {"type": m["last_sig"], "why": m.get("signal_txt"), "date": dates_by[x["yahoo"]][-1 - ago] if ago < len(dates_by[x["yahoo"]]) else None,
                                "bars_ago": ago, "price": float(re.search(r"ที่ ([\d.,]+)", m.get("signal_txt") or "").group(1).replace(",", "")) if re.search(r"ที่ ([\d.,]+)", m.get("signal_txt") or "") else None}
            x["fresh"] = ago == 0
        elif "error" not in m:
            x["last_signal"], x["fresh"] = None, False
    # สรุปสัญญาณ = คำตัดสินของสมองหมูหยองเท่านั้น (ไม่เอา B/S ดิบ) จะได้ไม่ขัดกับห้องหมูหยอง/กราฟ/LINE
    # ซื้อ = moo.act "ซื้อ" (B ใหม่ ≤2 แท่ง + ขาขึ้น + R:R ≥ 1:2) • ขาย = moo.act "ขาย" (S ใหม่ หรือหลุด Stop)
    # หุ้นที่ข้อมูลขาดช่วงถูกล็อกเป็น "รอ" อยู่แล้ว จึงไม่โผล่ในสรุปนี้
    act_of = lambda x: (x.get("moo") or {}).get("act")
    fresh_b = [x for x in out if act_of(x) == "ซื้อ"]
    fresh_s = [x for x in out if act_of(x) == "ขาย"]
    gap = lambda x: str((x.get("moo") or {}).get("why", "")).startswith("ข้อมูลราคาขาดช่วง")
    for x in out:   # fresh = หมูหยองสรุป ซื้อ/ขาย (รายงานเช้าอ่านช่องนี้) ไม่ใช่ B/S ดิบ
        x["fresh"] = act_of(x) in ("ซื้อ", "ขาย")
    recent = [x for x in out if x["last_signal"] and 1 <= x["last_signal"]["bars_ago"] <= 4 and not gap(x) and not x["fresh"]]

    def line(x):
        return f"{x['symbol']} {x['close']} ({x['date']}) → {act_of(x)}"
    summary = ["สัญญาณซื้อ: " + (", ".join(line(x) for x in fresh_b) or "ไม่มี"),
               "สัญญาณขาย: " + (", ".join(line(x) for x in fresh_s) or "ไม่มี")]
    doc = {"generated_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
           "generated_bkk": now.astimezone(BKK).strftime("%Y-%m-%d %H:%M"),
           "rules": "B/S + คำแนะนำ จาก docs/moo-core.js (ตัวเดียวกับ chart.html และบอท LINE) กราฟรายวัน 3 ปี; criteria = เกณฑ์ดาว",
           "summary": summary,
           "sense": sense,
           "verdict_rule": "ใช้ items[].moo.act / trend / why / alloc_pct / stop เท่านั้น (คำแนะนำ 5 คำ: ซื้อ ทยอยซื้อ รอ ไม่ซื้อ ขาย) — มาจาก docs/moo-core.js ตัวเดียวกับ chart.html และ LINE",
           "by_act": {a: [x["symbol"] for x in out if (x.get("moo") or {}).get("act") == a] for a in ("ซื้อ", "ทยอยซื้อ", "รอ", "ไม่ซื้อ", "ขาย")},
           "fresh_buy": [x["symbol"] for x in fresh_b], "fresh_sell": [x["symbol"] for x in fresh_s],
           "recent": [{"symbol": x["symbol"], **x["last_signal"]} for x in recent],
           "count": len(out), "failed": fails, "items": out}
    with open("docs/signals.json", "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
    print("\n".join(summary))
    print(f"scanned {len(out)}, failed {len(fails)}")
    for x in fails:
        print("  fail", x)
    return 0 if out else 1


if __name__ == "__main__":
    sys.exit(main())
