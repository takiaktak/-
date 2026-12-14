#!/usr/bin/env python3
"""หมูหยอง facts: ดึงกราฟวันจริงจาก Yahoo แล้วคำนวณ EMA50/200, RSI14, ATR14, ADX14, Volume, Stop 1.5×ATR, เป้า R:R 1:2
เขียน docs/facts.json ให้รายงานเช้าใช้ (ระบบคลาวด์ของรายงานดึง Yahoo เองไม่ได้)
ใช้: python3 tools/facts.py [TICKER ...]   (ตัวไทยใส่ .BK เอง หรือใส่ไว้ใน docs/facts-extra.txt บรรทัดละตัว)"""
import json, os, re, sys, time, urllib.parse, urllib.request
from datetime import datetime, timezone, timedelta

TH = 'PTT PTTEP ADVANC AOT CPALL KBANK SCB BBL KTB TTB TISCO KTC GULF BDMS BH BCH DELTA CPN CRC TRUE SCC MINT IVL TOP OR HMPRO BEM BTS CPAXT GPSC SAWAD MTC COM7 CBG OSP TU WHA AWC LH STA RBF CPF BJC KCE HANA PTTGC BANPU EGCO RATCH TIDLOR CREDIT NEO'.split()
US = 'NVDA MSFT AAPL AMZN GOOGL META AVGO TSLA AMD NFLX COST JPM V MA LLY UNH XOM BRK-B PLTR ORCL TSM ASML CRM WMT KO PG HD ABBV MU QCOM SPY QQQ IWM GLD VOO'.split()
MACRO = ['^SET.BK', '^GSPC', '^IXIC', '^VIX', 'GC=F', 'CL=F', 'BTC-USD', 'ETH-USD', 'SOL-USD', 'XRP-USD', 'DX-Y.NYB', 'THB=X', 'JPY=X', 'EURUSD=X', '^TNX']
BKK = timezone(timedelta(hours=7))

def get(sym):
    for a in range(3):
        host = 'query1' if a % 2 == 0 else 'query2'
        url = 'https://' + host + '.finance.yahoo.com/v8/finance/chart/' + urllib.parse.quote(sym) + '?range=2y&interval=1d'
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                res = json.load(r)['chart']['result'][0]
            q = res['indicators']['quote'][0]
            rows = [(t, o, h, l, c, v or 0) for t, o, h, l, c, v in zip(res['timestamp'], q['open'], q['high'], q['low'], q['close'], q['volume']) if None not in (o, h, l, c)]
            return rows
        except Exception as e:
            err = e; time.sleep(1 + a)
    raise err

def ema(xs, n):
    k, e, out = 2 / (n + 1), None, []
    for x in xs:
        e = x if e is None else x * k + e * (1 - k); out.append(e)
    return out

def wilder(xs, n):
    out, s = [], None
    for i, x in enumerate(xs):
        if i < n - 1: out.append(None); continue
        s = sum(xs[:n]) / n if i == n - 1 else (s * (n - 1) + x) / n
        out.append(s)
    return out

def calc(rows):
    c = [r[4] for r in rows]; h = [r[2] for r in rows]; l = [r[3] for r in rows]; v = [r[5] for r in rows]
    if len(c) < 60: return None
    up = [0] + [max(c[i] - c[i-1], 0) for i in range(1, len(c))]; dn = [0] + [max(c[i-1] - c[i], 0) for i in range(1, len(c))]
    au, ad = wilder(up[1:], 14), wilder(dn[1:], 14)
    rsi = 100 - 100 / (1 + au[-1] / ad[-1]) if ad[-1] else 100.0
    tr = [h[0] - l[0]] + [max(h[i] - l[i], abs(h[i] - c[i-1]), abs(l[i] - c[i-1])) for i in range(1, len(c))]
    atr = wilder(tr, 14)[-1]
    pdm = [0] + [max(h[i] - h[i-1], 0) if h[i] - h[i-1] > l[i-1] - l[i] else 0 for i in range(1, len(c))]
    mdm = [0] + [max(l[i-1] - l[i], 0) if l[i-1] - l[i] > h[i] - h[i-1] else 0 for i in range(1, len(c))]
    trs, ps, ms = wilder(tr[1:], 14), wilder(pdm[1:], 14), wilder(mdm[1:], 14)
    dx = []
    for t, pp, mm in zip(trs, ps, ms):
        if t is None or not t: continue
        pdi, mdi = 100 * pp / t, 100 * mm / t
        dx.append(abs(pdi - mdi) / (pdi + mdi) * 100 if pdi + mdi else 0)
    adx = wilder(dx, 14)[-1] if len(dx) >= 28 else None
    e50, e200 = ema(c, 50)[-1], (ema(c, 200)[-1] if len(c) >= 200 else None)
    p = c[-1]; v5 = sum(v[-5:]) / 5; v20 = sum(v[-20:]) / 20
    hi20, lo20 = max(h[-20:]), min(l[-20:])
    checks = {
        'เหนือEMA50': p > e50,
        'EMA50>EMA200': e200 is not None and e50 > e200,
        'เหนือEMA200': e200 is not None and p > e200,
        'RSI50-70': 50 <= rsi <= 70,
        'ใกล้high20วัน': p >= 0.97 * hi20,
        'Vol5>Vol20': v20 > 0 and v5 > v20,
        'ADX>20': adx is not None and adx > 20,
    }
    stop = p - 1.5 * atr; risk = p - stop
    score = sum(checks.values())
    return {
        'date': datetime.fromtimestamp(rows[-1][0], BKK).strftime('%Y-%m-%d'), 'close': round(p, 4),
        'chg1d_pct': round((p / c[-2] - 1) * 100, 2), 'ema50': round(e50, 4), 'ema200': round(e200, 4) if e200 else None,
        'rsi14': round(rsi, 1), 'atr14': round(atr, 4), 'adx14': round(adx, 1) if adx else None,
        'vol5_vs_vol20': round(v5 / v20, 2) if v20 else None, 'high20': round(hi20, 4), 'low20': round(lo20, 4),
        'high52w': round(max(h[-250:]), 4), 'stop_1_5atr': round(stop, 4), 'target_rr2': round(p + 2 * risk, 4),
        'checks': checks, 'score7': score,
        'trend': 'ขาขึ้น' if e200 and p > e50 > e200 else ('ขาลง' if e200 and p < e50 < e200 else 'ไซด์เวย์/ผสม'),
    }

def main():
    extra = sys.argv[1:]
    if os.path.exists('docs/facts-extra.txt'):
        extra += [x.strip() for x in open('docs/facts-extra.txt', encoding='utf-8') if x.strip() and not x.startswith('#')]
    try:  # ตัวที่รายงานเช้าล่าสุดพูดถึง
        mt = json.load(open('docs/morning.json', encoding='utf-8')).get('text', '')
        extra += [t + '.BK' for t in re.findall(r'\b[A-Z]{2,7}\b', mt) if t not in ('SET', 'EMA', 'RSI', 'ATR', 'ADX', 'BTC', 'ETH', 'SOL', 'XRP', 'ETF', 'ESG', 'VIX', 'THB', 'USD', 'KS', 'US', 'AI', 'WTI', 'DXY', 'PPI', 'CPI', 'ECB', 'BOE', 'BOJ', 'FOMC', 'GDP', 'NFP', 'WSJ', 'OK')]
    except Exception:
        pass
    syms, seen = [], set()
    for s in [t + '.BK' for t in TH] + US + MACRO + extra:
        if s not in seen: seen.add(s); syms.append(s)
    out, fail = {}, []
    for s in syms:
        try:
            r = calc(get(s))
            if r: out[s] = r
            else: fail.append(s)
        except Exception:
            fail.append(s)
        time.sleep(0.15)
    doc = {'generated': datetime.now(BKK).strftime('%Y-%m-%d %H:%M'), 'source': 'Yahoo Finance daily (คำนวณโดย tools/facts.py)',
           'note': 'score7 = เกณฑ์ที่ผ่านจริง 7 ข้อ; stop = close-1.5×ATR14; target = R:R 1:2; ราคาเป็นราคาปิดของ date', 'failed': fail, 'symbols': out}
    os.makedirs('docs', exist_ok=True)
    json.dump(doc, open('docs/facts.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'ok {len(out)} symbols, failed {len(fail)}: {fail[:20]}')

if __name__ == '__main__':
    import urllib.parse
    main()
