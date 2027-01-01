// หุ้นไทยทุกตัว: resolveSym_ ของ LINE v52 เลือกตัวไหน (ค้นชื่อ Yahoo จริง อ่านอย่างเดียว)
const fs=require('fs'),vm=require('vm');
const src=fs.readFileSync(__dirname+'/res.js','utf8'),L=JSON.parse(fs.readFileSync('/tmp/th.json'));
const UA={headers:{'User-Agent':'Mozilla/5.0'}},sl=t=>new Promise(r=>setTimeout(r,t));
const get=async u=>{for(let i=0;i<5;i++){try{const r=await fetch(u,UA);if(r.status===200)return[200,await r.text()];if(r.status===404)return[404,''];}catch(e){}await sl(1500*(i+1))}return[500,'']};
const T=Object.keys(L).filter(s=>/^[A-Z][A-Z0-9]{0,7}\.BK$/.test(s)).map(s=>s.slice(0,-3)),res={};
(async()=>{const q=T.slice();await Promise.all([...Array(5)].map(async()=>{for(let t;(t=q.shift());){
 const [code,txt]=await get('https://query1.finance.yahoo.com/v1/finance/search?q='+t+'&quotesCount=6&newsCount=0');
 const x={logErr_:()=>{},CacheService:{getScriptCache:()=>({get:()=>null,put(){}})},UrlFetchApp:{fetch:()=>({getResponseCode:()=>code,getContentText:()=>txt})},ohlc_:()=>({bars:[1]})};
 vm.createContext(x);vm.runInContext(src,x);let qs=[];try{qs=JSON.parse(txt).quotes}catch(e){}
 const e=qs.find(z=>z.symbol===t);res[t]={code,out:x.resolveSym_(t),ex:e&&[e.quoteType,e.exchDisp,e.shortname||e.longname],bk:qs.some(z=>z.symbol===t+'.BK')};}}));
 const v=Object.entries(res),bad=v.filter(([t,r])=>r.out!==t+'.BK');
 console.log('DUP total '+v.length+' searchfail '+v.filter(([,r])=>r.code!==200).length+' wrong '+bad.length);
 bad.forEach(([t,r])=>console.log('DUP '+JSON.stringify([t,r.out,r.ex,r.bk,L[t+'.BK']])));
})();
