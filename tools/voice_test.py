import os, sys, subprocess, importlib.util
# calm "father teaching his kid" sample text (same script for all variants)
T=("สวัสดีครับ วันนี้หุ้นไทยค่อนข้างเงียบ | ผมพ่อหนุ่มหัวหยองครับ | หุ้นไทยปิดที่หนึ่งพันสี่ร้อยสี่สิบเอ็ดจุด | "
   "ยังแกว่งอยู่ในกรอบเดิมครับ | ตัวที่หมูหยองจับตา คือโกลบอลเฮาส์ ร้านวัสดุก่อสร้าง | "
   "กราฟยังเป็นขาขึ้น แต่ขอรอให้ราคาย่อลงมาก่อน | แปลว่า ยังไม่ต้องรีบนะครับ | ใจเย็นๆ รอจังหวะที่ดีกว่าครับ")
os.makedirs('docs/voice-test',exist_ok=True)
WARM='highshelf=f=4500:g=-5,lowshelf=f=180:g=2,acompressor=threshold=-20dB:ratio=2.5:attack=20:release=200,volume=0.9'
def load(env,i):
    os.environ.update(env)
    spec=importlib.util.spec_from_file_location(f'b{i}','tools/build.py'); b=importlib.util.module_from_spec(spec); sys.argv=['x']; spec.loader.exec_module(b); return b
for i,(name,env) in enumerate([
    ('now',   {'NEWS_STYLE':'sent-join','RATE':'+8%','PITCH':'+3Hz','SENT_GAP':'0.28','SOFT_FX':''}),
    ('soft-A',{'NEWS_STYLE':'flow','RATE':'-6%','PITCH':'-2Hz','SENT_GAP':'0.28','SOFT_FX':WARM}),
    ('soft-B',{'NEWS_STYLE':'sent-join','RATE':'-8%','PITCH':'-3Hz','SENT_GAP':'0.5','SOFT_FX':WARM}),
    ('soft-C',{'NEWS_STYLE':'flow','RATE':'-12%','PITCH':'-5Hz','SENT_GAP':'0.28','SOFT_FX':WARM})]):
    b=load(env,i); b.speak(T,f'/tmp/{name}.mp3'); print(name,'engine',b.ENGINE)
    subprocess.run(['cp',f'/tmp/{name}.mp3',f'docs/voice-test/{name}.mp3'],check=True)
