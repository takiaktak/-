import os, sys, subprocess, importlib.util
# 27 Dec 2026: user says voice is boring, some words unclear, too "AI". Compare current voice vs more human free options.
OLD=("สวัสดีครับ วันนี้วันอาทิตย์ ตลาดยังหยุดอยู่ครับ | ผมพ่อหนุ่มหัวหยองครับ | ตัวน่าจับตายังเป็น เคซีอีครับ บริษัททำแผงวงจรไฟฟ้า | "
     "ภาพเป็นขาขึ้น แต่แรงยังไม่มาก | ถ้าสนใจ ให้รอดูพรุ่งนี้ว่ามีแท่งเขียวเหนือหกสิบบาทไหม | จุดตัดขาดทุนอ้างอิงห้าสิบหกบาทครึ่ง เป้าหกสิบเก้าบาท")
NEW=("สวัสดีครับทุกคน ผมพ่อหนุ่มหัวหยองเองครับ | วันอาทิตย์แบบนี้ พักผ่อนกันอยู่ใช่ไหมครับ | งั้นเรามาคุยเรื่องหุ้นกันสบายๆ นะ | "
     "ตัวที่ผมแอบจับตาอยู่ ก็คือ KCE ครับ | บริษัทนี้ทำแผงวงจรไฟฟ้า ที่อยู่ในรถยนต์นั่นแหละ | ราคาปิดล่าสุด 60.75 บาท | "
     "กราฟยังขึ้นอยู่นะครับ แต่แรงยังไม่ค่อยมี | เพราะฉะนั้น ไม่ต้องรีบ | พรุ่งนี้ลองดูก่อนว่า ยืนเหนือ 60 บาทได้ไหม | "
     "ส่วนจุดตัดขาดทุนอ้างอิง อยู่ที่ 56.55 บาท และเป้าแรก 69.14 บาทครับ")
os.makedirs('docs/voice-test',exist_ok=True)
for f in os.listdir('docs/voice-test'): os.remove('docs/voice-test/'+f)
LIGHT='highshelf=f=6000:g=-2,lowshelf=f=150:g=1.5,acompressor=threshold=-18dB:ratio=2:attack=15:release=150'
def load(env,i):
    for k in ('VOICE','TTS','TH_NORM','PROSODY','RATE','PITCH','SENT_GAP','SOFT_FX','NEWS_STYLE'): os.environ.pop(k,None)
    os.environ.update(env)
    spec=importlib.util.spec_from_file_location(f'b{i}','tools/build.py'); b=importlib.util.module_from_spec(spec); sys.argv=['x']; spec.loader.exec_module(b); return b
V=[('1-now',OLD,{}),
   ('2-niwat-talk',NEW,{'TH_NORM':'1','PROSODY':'vary','RATE':'-2%','PITCH':'+0Hz','SENT_GAP':'0.35','SOFT_FX':LIGHT}),
   ('3-andrew',NEW,{'TH_NORM':'1','VOICE':'en-US-AndrewMultilingualNeural','RATE':'+0%','PITCH':'+0Hz','SENT_GAP':'0.35','SOFT_FX':LIGHT}),
   ('4-brian',NEW,{'TH_NORM':'1','VOICE':'en-US-BrianMultilingualNeural','RATE':'+0%','PITCH':'+0Hz','SENT_GAP':'0.35','SOFT_FX':LIGHT})]
for i,(name,T,env) in enumerate(V):
    try:
        b=load(env,i); b.speak(T,f'/tmp/{name}.mp3'); print(name,'engine',b.ENGINE)
        subprocess.run(['cp',f'/tmp/{name}.mp3',f'docs/voice-test/{name}.mp3'],check=True)
    except Exception as e: print(name,'FAILED',str(e)[:200])
