import os, sys, subprocess, importlib.util
T=("ข่าวใหญ่ส่งท้ายสัปดาห์ครับ! | เฟดขึ้นดอกเบี้ยแล้ว | หุ้นอเมริการ่วงทันที สามเปอร์เซ็นต์! | "
   "แล้วหุ้นไทยล่ะ? | วันนี้ลุ้นกันที่หนึ่งพันสี่ร้อยสี่สิบสี่จุด | หลุดเมื่อไหร่ หยุดซื้อก่อนเลยครับ | "
   "หุ้นแรกที่ต้องจับตา ซีพีออลล์! | เจ้าของร้านเซเว่นอีเลฟเว่น | ขายของในประเทศ ไม่สะเทือนกระแสเอไอ | "
   "แปลว่า ตลาดผันผวนแค่ไหน ตัวนี้ก็ยังทนครับ!")
os.makedirs('docs/voice-test',exist_ok=True)
def load(env):
    os.environ.update(env)
    spec=importlib.util.spec_from_file_location('b'+env['NEWS_STYLE']+env['RATE'],'tools/build.py'); b=importlib.util.module_from_spec(spec); sys.argv=['x']; spec.loader.exec_module(b); return b
for name,env in [('news-A',{'NEWS_STYLE':'sent-join','RATE':'+8%','PITCH':'+3Hz','SENT_GAP':'0.28'}),
                 ('news-B',{'NEWS_STYLE':'sent','RATE':'+8%','PITCH':'+3Hz','SENT_GAP':'0.28'}),
                 ('news-C',{'NEWS_STYLE':'sent-join','RATE':'+14%','PITCH':'+6Hz','SENT_GAP':'0.22'})]:
    b=load(env); b.speak(T,f'/tmp/{name}.mp3'); print(name,'engine',b.ENGINE)
    subprocess.run(['cp',f'/tmp/{name}.mp3',f'docs/voice-test/{name}.mp3'],check=True)
# C2 = news-A with a light synthetic news bed under the voice
subprocess.run(['ffmpeg','-y','-loglevel','error','-i','/tmp/news-A.mp3','-f','lavfi','-i',
 "aevalsrc='0.05*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*2*t))+0.04*sin(2*PI*330*t)*(0.5+0.5*sin(2*PI*1*t))+0.03*sin(2*PI*440*t)*(gt(mod(t,0.5),0.25))':s=24000:d=40",
 '-filter_complex','[1:a]volume=0.5,afade=t=in:d=1[m];[0:a][m]amix=inputs=2:duration=first:dropout_transition=0[o]','-map','[o]','docs/voice-test/news-A-music.mp3'],check=True)
