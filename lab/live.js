// ถามบอทตัวจริงผ่านช่องตุ๊กตาหมูหยอง แล้วเทียบราคาในคำตอบกับราคาปิดของหุ้นที่ควรได้
const fs=require('fs'),{execFileSync}=require('child_process');
const R=fs.readFileSync(__dirname+'/../docs/moo-sym.js','utf8').match(/https:\/\/script\.google\.com\/macros\/s\/[^'"?\s]+\/exec/)[0];
const get=u=>new Promise(r=>require('child_process').execFile('curl',['-sL','-m','50',u],{encoding:'utf8'},(e,o)=>{try{r(JSON.parse(o))}catch(x){r({err:String(o).slice(0,120)})}}));
const Q={EA:'EA.BK',TKN:'TKN.BK',CPW:'CPW.BK',JAS:'JAS.BK',KGI:'KGI.BK',NVDA:'NVDA',V:'V',MA:'MA',BTC:'BTC-USD',KCE:'KCE.BK','KCE.US':'KCE',or:'OR.BK'};
(async()=>{let ok=0;const ks=Object.keys(Q);await Promise.all(ks.map(async(k,i)=>{await new Promise(r=>setTimeout(r,i*1500));
const [a,o]=await Promise.all([get(R+'?pet='+encodeURIComponent(k+' น่าซื้อไหม')),get(R+'?ohlc='+Q[k]+'&tf=D')]);const b=(o.bars||[]).slice(-4).map(x=>x.c),t=String(a.a||a.err||'');
const n=(t.replace(/,/g,'').match(/\d+(\.\d+)?/g)||[]).map(Number);const hit=b.some(c=>n.some(x=>Math.abs(x-c)<=Math.max(0.006,c*0.0006)));if(hit)ok++;
console.log('Q '+(hit?'OK ':'CHECK ')+k+' => '+Q[k]+' '+o.cur+' closes '+b.map(c=>+c.toFixed(2)).join('/')+' | '+t.replace(/\n/g,' ').slice(0,330))}));console.log('Q LIVE '+ok+'/'+ks.length)})();
