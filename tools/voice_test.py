import subprocess, os, sys
from gtts import gTTS
T="สวัสดีครับทุกคน ผมหมูหยองมารายงานข่าวหุ้นประจำวันครับ วันนี้ตลาดหุ้นไทยปิด พรุ่งนี้เปิดตามปกติ หุ้นที่น่าจับตามีสามตัว คือ ซีพีออลล์ บีอีเอ็ม และไมเนอร์ครับ"
os.makedirs('docs/voice-test',exist_ok=True)
gTTS(T,lang='th').save('/tmp/g.mp3')
def fx(src,af,out): subprocess.run(['ffmpeg','-y','-loglevel','error','-i',src,'-af',af,'-b:a','96k',out],check=True)
# gTTS (female) -> younger boyish: lower pitch & formants a little, speed up
fx('/tmp/g.mp3','asetrate=24000*0.90,aresample=24000,atempo=1.25','docs/voice-test/boy-A.mp3')
fx('/tmp/g.mp3','asetrate=24000*0.86,aresample=24000,rubberband=pitch=1.04:formant=preserved,atempo=1.28','docs/voice-test/boy-B.mp3')
fx('/tmp/g.mp3','rubberband=pitch=0.84:formant=preserved,atempo=1.2','docs/voice-test/boy-C.mp3')
