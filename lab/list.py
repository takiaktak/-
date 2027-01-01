# รายชื่อหุ้นไทยทั้งตลาดจาก Yahoo (อ่านอย่างเดียว)
import yfinance as yf, json
from yfinance import EquityQuery as Q
out={}
for ex in ('SET',):
    off=0
    while True:
        r=yf.screen(Q('eq',['exchange',ex]),offset=off,size=250,sortField='intradaymarketcap',sortAsc=False)
        qs=r.get('quotes',[])
        for q in qs: out[q['symbol']]=[q.get('marketCap'),q.get('regularMarketPrice'),q.get('shortName')]
        off+=250
        if len(qs)<250 or off>3000: break
json.dump(out,open('/tmp/th.json','w'))
print('LIST',len(out))
