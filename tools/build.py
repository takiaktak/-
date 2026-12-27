"""หมูหยองนิวส์: build daily clip from episodes/<date>.json
episode = {"date":"YYYY-MM-DD","text":"LINE text summary","segments":[{"title":..,"lines":[..],"narration":..}]}
"""
import sys, os, json, subprocess, asyncio, wave, struct, math, shutil
from PIL import Image, ImageDraw, ImageFont
import edge_tts, time
VOICE=os.environ.get('VOICE','th-TH-NiwatNeural'); LESSON_RUN=any('learn-' in a for a in sys.argv[1:])  # lessons: slower, higher boy-like voice (8-12 y/o feel)
RATE=os.environ.get('RATE','-8%'); PITCH=os.environ.get('PITCH','-3Hz')  # same male-host voice for daily clips and lessons (user 2026-12-08)
W,H=1280,720; FPS=12
def font(name,size):
    for p in [f'/usr/share/fonts/opentype/tlwg/{name}.otf', f'/usr/share/fonts/truetype/tlwg/{name}.ttf']:
        if os.path.exists(p): return ImageFont.truetype(p,size,layout_engine=ImageFont.Layout.RAQM)
    raise SystemExit('Thai font missing: '+name)
ft=font('Loma-Bold',58); fb=font('Loma',36); fs=font('Loma',26)
PRESENTER=None
_pp=os.environ.get('PRESENTER_IMG','')
if _pp and os.path.exists(_pp): PRESENTER=Image.open(_pp).convert('RGBA')
exec(open(os.path.join(os.path.dirname(__file__),'anchor_src.py'),encoding='utf-8').read())
def strip(s): return ''.join(ch for ch in s if ord(ch)<0x2000 or 0x2010<=ord(ch)<=0x2030)
SHOW='หมูหยองนิวส์'
ANCHOR_NAME=os.environ.get('ANCHOR_NAME','พ่อหนุ่มหัวหยอง')
def slide(seg,i,n,mouth):
    im=Image.new('RGB',(W,H),'#10192b'); d=ImageDraw.Draw(im)
    d.rectangle([0,0,W,120],fill='#1d2c4a'); d.text((60,28),strip(seg['title']),font=ft,fill='#ffd166')
    for j,l in enumerate(seg['lines'][:4]): d.text((50,180+j*95),'• '+strip(l),font=fb,fill='#f1f1f1')
    if PRESENTER is not None:
        im.paste(PRESENTER,(840,95),PRESENTER); d.rounded_rectangle([840,95,1240,595],36,outline='#ffd166',width=4)
    else:
        anchor(d,1080,430)
    if mouth and PRESENTER is None:
        x,y=1080,370; d.ellipse([x-14,y+38,x+14,y+64],fill='#b8405e'); d.ellipse([x-8,y+52,x+8,y+62],fill='#ff8fab')
    d.rounded_rectangle([860,545,1220,590],14,fill='#1f6feb'); d.text((880,552),ANCHOR_NAME,font=fs,fill='#fff')
    d.rectangle([0,600,W,660],fill='#1f6feb'); d.text((30,612),SHOW+'  •  '+strip(seg['title']),font=fs,fill='#fff')
    d.text((60,670),f'หมูหยอง ชนะหุ้น  |  {i+1}/{n}  |  ไม่ใช่คำแนะนำการลงทุน ผู้ลงทุนตัดสินใจเอง',font=fs,fill='#8899bb')
    return im
async def _edge(text,out,rate=None,pitch=None):
    await edge_tts.Communicate(text,VOICE,rate=rate or RATE,pitch=pitch or PITCH).save(out)
# ---- pronunciation fixes (TH_NORM=1): tickers, English words, numbers -> spoken Thai ----
LEX={'SET':'เซ็ต','SET50':'เซ็ตห้าสิบ','PTT':'ปตท.','KCE':'เคซีอี','BDMS':'บีดีเอ็มเอส','KTC':'เคทีซี','CPALL':'ซีพีออลล์','GLOBAL':'โกลบอลเฮาส์',
 'DELTA':'เดลต้า','BRK-B':'เบิร์กเชียร์','INDA':'อินด้า','SPY':'เอสแอนด์พีห้าร้อย','QQQ':'แนสแด็ก','BTC':'บิตคอยน์','ETF':'อีทีเอฟ',
 'ESG':'อีเอสจี','Thai ESG':'ไทยอีเอสจี','Fibo':'ฟีโบ','RSI':'อาร์เอสไอ','EMA':'อีเอ็มเอ','SPCX':'สเปซเอ็กซ์','AI':'เอไอ','Fed':'เฟด','GDP':'จีดีพี','stop':'จุดตัดขาดทุน','Stop':'จุดตัดขาดทุน'}
LET=dict(zip('ABCDEFGHIJKLMNOPQRSTUVWXYZ','เอ บี ซี ดี อี เอฟ จี เอช ไอ เจ เค แอล เอ็ม เอ็น โอ พี คิว อาร์ เอส ที ยู วี ดับเบิลยู เอ็กซ์ วาย แซด'.split()))
_D='ศูนย์ หนึ่ง สอง สาม สี่ ห้า หก เจ็ด แปด เก้า'.split(); _P=['','สิบ','ร้อย','พัน','หมื่น','แสน']
def _int_th(n):
    if n==0: return 'ศูนย์'
    if n>=1000000: return _int_th(n//1000000)+'ล้าน'+(_int_th(n%1000000) if n%1000000 else '')
    s=str(n); L=len(s); o=''
    for i,c in enumerate(s):
        d=int(c); pos=L-1-i
        if d==0: continue
        if pos==1 and d==1: o+='สิบ'; continue
        if pos==1 and d==2: o+='ยี่สิบ'; continue
        if pos==0 and d==1 and L>1: o+='เอ็ด'; continue
        o+=_D[d]+_P[pos]
    return o
def _num_th(m):
    t=m.group(0).replace(',','')
    if '.' in t:
        a,b=t.split('.'); return _int_th(int(a or 0))+'จุด'+''.join(_D[int(c)] for c in b)
    return _int_th(int(t))
def normalize_th(t):
    t=t.replace('%',' เปอร์เซ็นต์').replace('$',' ดอลลาร์').replace('–',' ถึง ').replace('+',' บวก ')
    for k in sorted(LEX,key=len,reverse=True): t=_re.sub(r'(?<![A-Za-z])'+_re.escape(k)+r'(?![A-Za-z0-9])',LEX[k],t)
    t=_re.sub(r'\d[\d,]*(\.\d+)?',_num_th,t)
    t=_re.sub(r'\b[A-Z]{2,6}\b',lambda m:''.join(LET[c] for c in m.group(0)),t)
    return t
# ---- cloud voices (opt-in): Gemini TTS / Google Chirp 3 HD; need a key in GitHub secrets ----
def _gemini(text,out):
    import urllib.request,base64
    key=os.environ['GEMINI_API_KEY']; model=os.environ.get('GEMINI_TTS_MODEL','gemini-3.8-flash-tts-preview')
    style=os.environ.get('GEMINI_STYLE','อ่านแบบผู้ชายไทยวัยหนุ่ม เล่าข่าวหุ้นให้เพื่อนฟัง เป็นธรรมชาติ อบอุ่น มีขึ้นมีลง ไม่เร็วเกินไป')
    body={'contents':[{'parts':[{'text':style+':\n'+text}]}],'generationConfig':{'responseModalities':['AUDIO'],
          'speechConfig':{'voiceConfig':{'prebuiltVoiceConfig':{'voiceName':os.environ.get('GEMINI_VOICE','Charon')}}}}}
    rq=urllib.request.Request(f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',json.dumps(body).encode(),{'Content-Type':'application/json','x-goog-api-key':key})
    d=json.load(urllib.request.urlopen(rq,timeout=180)); pcm=base64.b64decode(d['candidates'][0]['content']['parts'][0]['inlineData']['data'])
    open(out+'.pcm','wb').write(pcm)
    subprocess.run(['ffmpeg','-y','-loglevel','error','-f','s16le','-ar','24000','-ac','1','-i',out+'.pcm',out],check=True)
def _chirp(text,out):
    import urllib.request,base64
    key=os.environ['GOOGLE_TTS_KEY']; v=os.environ.get('CHIRP_VOICE','th-TH-Chirp3-HD-Charon')
    body={'input':{'text':text},'voice':{'languageCode':'th-TH','name':v},'audioConfig':{'audioEncoding':'MP3','speakingRate':float(os.environ.get('CHIRP_RATE','0.95'))}}
    rq=urllib.request.Request('https://texttospeech.googleapis.com/v1/text:synthesize',json.dumps(body).encode(),{'Content-Type':'application/json','x-goog-api-key':key})
    open(out,'wb').write(base64.b64decode(json.load(urllib.request.urlopen(rq,timeout=120))['audioContent']))
ENGINE=os.environ.get('TTS','auto')   # auto = edge -> gtts fallback
def tts(text,out,rate=None,pitch=None):
    global ENGINE
    if os.environ.get('TH_NORM')=='1': text=normalize_th(text)
    if ENGINE in('gemini','chirp'):
        for attempt in range(3):
            try: return (_gemini if ENGINE=='gemini' else _chirp)(text,out)
            except Exception as e: print(ENGINE,'failed:',str(e)[:200]); time.sleep(5*(attempt+1))
        print('cloud voice failed, falling back to edge'); ENGINE='auto'
    if ENGINE in('auto','edge'):
        for attempt in range(6):
            try:
                asyncio.run(_edge(text,out,rate,pitch))
                if os.path.getsize(out)>0: ENGINE='edge'; return
            except Exception as e: print('edge-tts failed:',str(e)[:120])
            time.sleep(4*(attempt+1))
        if ENGINE!='edge': ENGINE='gtts'
        print('edge-tts unavailable for this segment, using gTTS')
    from gtts import gTTS
    raw=out+'.raw.mp3'; gTTS(text,lang='th').save(raw)
    # gTTS is slow-ish and plain: speed up a bit and brighten for a cute anchor tone
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',raw,'-af',os.environ.get('GTTS_AF','asetrate=24000*0.92,aresample=24000,atempo=0.95'),out],check=True)
import re as _re
STYLE=os.environ.get('NEWS_STYLE','sent-join')   # raw | sent | sent-join
GAP=float(os.environ.get('SENT_GAP','0.5'))
def split_sentences(text):
    # explicit breaks win: "|" or newline written by the script author
    if '|' in text or '\n' in text:
        return [x.strip() for x in text.replace('|','\n').split('\n') if x.strip()]
    # otherwise group space-separated phrases into sentences of a natural length
    out=[]; cur=[]
    for ph in text.split():
        cur.append(ph)
        n=sum(len(x) for x in cur)
        if ph.endswith('ครับ') or n>=int(os.environ.get('SENT_MIN','28')):
            out.append(' '.join(cur)); cur=[]
    if cur:
        if out and sum(len(x) for x in cur)<10: out[-1]+=' '+' '.join(cur)
        else: out.append(' '.join(cur))
    return out or [text]
def smooth(sent):
    # join Thai-to-Thai spaces so a sentence is read in one breath; keep spaces next to Latin/digits
    return _re.sub(r'(?<=[\u0E00-\u0E7F])\s+(?=[\u0E00-\u0E7F])','',sent) if STYLE=='sent-join' else sent
SOFT=os.environ.get('SOFT_FX','highshelf=f=4500:g=-5,lowshelf=f=180:g=2,acompressor=threshold=-20dB:ratio=2.5:attack=20:release=200,volume=0.9')  # user 2026-12-20: soft B   # optional warm/soft post-filter, e.g. calm father-teaching tone
def speak(text,out):
    if SOFT:
        raw=out+'.raw.mp3'; _speak(text,raw)
        subprocess.run(['ffmpeg','-y','-loglevel','error','-i',raw,'-af',SOFT,'-b:a','128k',out],check=True); return
    _speak(text,out)
def _speak(text,out):
    if STYLE=='raw': return tts(text,out)
    if STYLE=='flow':   # one TTS call per segment: sentences joined with natural pauses, no hard cuts
        return tts(' '.join(_re.sub(r'(?<=[\u0E00-\u0E7F])\s+(?=[\u0E00-\u0E7F])','',x).rstrip('!')+(' ' if x.endswith(('?','ครับ')) else '') for x in split_sentences(text)),out)
    if ENGINE in('gemini','chirp'):   # cloud voices read a whole segment naturally in one call
        return tts(' '.join(x.strip() for x in split_sentences(text)),out)
    sents=split_sentences(text); parts=[]
    for k,snt in enumerate(sents):
        f=f'{out}.s{k}.mp3'; r=p=None
        if os.environ.get('PROSODY')=='vary':   # rise and fall like a person: brighter openers/questions, slower calm endings
            br=int(RATE.rstrip('%')); bp=int(PITCH.rstrip('Hz'))
            if snt.rstrip().endswith(('ไหม','ไหมครับ','?','หรือเปล่า','ใช่ไหมครับ')): dr,dp=0,6
            elif k==0: dr,dp=4,4
            elif k==len(sents)-1: dr,dp=-5,-3
            else: dr,dp=[2,-2,0][k%3],[2,-1,1][k%3]
            r=f'{br+dr:+d}%'; p=f'{bp+dp:+d}Hz'
        tts(smooth(snt),f,r,p); parts.append(f)
    if len(parts)==1: shutil.copy(parts[0],out); return
    args=['ffmpeg','-y','-loglevel','error']
    for f in parts: args+=['-i',f]
    flt=''.join(f'[{k}:a]aresample=24000,aformat=channel_layouts=mono,apad=pad_dur={GAP}[a{k}];' for k in range(len(parts)))
    flt+=''.join(f'[a{k}]' for k in range(len(parts)))+f'concat=n={len(parts)}:v=0:a=1[o]'
    subprocess.run(args+['-filter_complex',flt,'-map','[o]','-b:a','128k',out],check=True)
def main(ep_path):
    global SHOW
    ep=json.load(open(ep_path,encoding='utf-8')); SHOW=ep.get('show',SHOW); lesson=ep.get('lesson'); slot=ep.get('slot',''); date=('learn-'+lesson) if lesson else ep['date']+('-'+slot if slot else ''); segs=ep['segments']
    tmp=f'/tmp/build-{date}'; shutil.rmtree(tmp,ignore_errors=True); os.makedirs(tmp)
    parts=[]
    for i,seg in enumerate(segs):
        mp3=f'{tmp}/a{i}.mp3'; wav=f'{tmp}/a{i}.wav'
        speak(seg['narration'],mp3)
        subprocess.run(['ffmpeg','-y','-loglevel','error','-i',mp3,'-af','apad=pad_dur=0.7','-ac','1','-ar','24000',wav],check=True)
        slide(seg,i,len(segs),False).save(f'{tmp}/c{i}.png'); slide(seg,i,len(segs),True).save(f'{tmp}/o{i}.png')
        w=wave.open(wav); sr=w.getframerate(); raw=w.readframes(w.getnframes()); nS=len(raw)//2
        smp=struct.unpack('<%dh'%nS,raw); step=sr//FPS
        with open(f'{tmp}/l{i}.txt','w') as f:
            for k in range(0,nS,step):
                s=smp[k:k+step]; rms=math.sqrt(sum(v*v for v in s)/max(1,len(s)))
                f.write(f"file '{'o' if rms>1800 and (k//step)%3 else 'c'}{i}.png'\nduration {1/FPS}\n")
            f.write(f"file 'c{i}.png'\n")
        subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',f'{tmp}/l{i}.txt','-i',wav,'-c:v','libx264','-pix_fmt','yuv420p','-r',str(FPS),'-c:a','aac','-b:a','96k','-ar','44100','-shortest',f'{tmp}/p{i}.mp4'],check=True)
        parts.append(f'{tmp}/p{i}.mp4')
    open(f'{tmp}/all.txt','w').write(''.join(f"file '{p}'\n" for p in parts))
    os.makedirs('docs/clips',exist_ok=True)
    out=f'docs/clips/{date}.mp4'; prev=f'docs/clips/{date}.jpg'
    subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',f'{tmp}/all.txt','-c','copy','-movflags','+faststart',out],check=True)
    Image.open(f'{tmp}/c0.png').convert('RGB').resize((640,360)).save(prev,quality=85)
    dur=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',out],capture_output=True,text=True).stdout)
    if dur>15*60: raise SystemExit(f'clip too long: {dur:.0f}s (max 15 min)')
    if lesson:
        print('built lesson',out,round(dur),'s'); return
    if not LESSON_RUN: json.dump({'date':ep['date'],'video':f'clips/{date}.mp4','preview':f'clips/{date}.jpg','duration_ms':int(dur*1000),'text':ep.get('text','')},open('docs/latest-am.json' if slot=='am' else 'docs/latest.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)
    # keep only last 14 days (evening + morning clips)
    clips=sorted(f for f in os.listdir('docs/clips') if f.endswith('.mp4') and not f.startswith('learn-'))
    for old in clips[:-28]:
        for ext in ('.mp4','.jpg'):
            p='docs/clips/'+old[:-4]+ext
            if os.path.exists(p): os.remove(p)
    print('built',out,round(dur),'s, voice engine:',ENGINE)
if __name__=='__main__': main(sys.argv[1])
