# 27 Dec 2026: user chose Google Chirp 3 HD Thai. Needs GitHub secret GOOGLE_TTS_KEY.
import os, sys, subprocess, importlib.util
NEW=("สวัสดีครับทุกคน ผมพ่อหนุ่มหัวหยองเองครับ | วันอาทิตย์แบบนี้ พักผ่อนกันอยู่ใช่ไหมครับ | งั้นเรามาคุยเรื่องหุ้นกันสบายๆ นะ | "
     "ตัวที่ผมแอบจับตาอยู่ ก็คือ KCE ครับ | บริษัทนี้ทำแผงวงจรไฟฟ้า ที่อยู่ในรถยนต์นั่นแหละ | ราคาปิดล่าสุด 60.75 บาท | "
     "กราฟยังขึ้นอยู่นะครับ แต่แรงยังไม่ค่อยมี | เพราะฉะนั้น ไม่ต้องรีบ | พรุ่งนี้ลองดูก่อนว่า ยืนเหนือ 60 บาทได้ไหม | "
     "ส่วนจุดตัดขาดทุนอ้างอิง อยู่ที่ 56.55 บาท และเป้าแรก 69.14 บาทครับ")
if not os.environ.get('GOOGLE_TTS_KEY'): sys.exit('GOOGLE_TTS_KEY secret is not set')
os.makedirs('docs/voice-test',exist_ok=True)
# male Chirp 3 HD voices
for v in ('Charon','Puck','Orus','Iapetus','Algenib','Schedar'):
    os.environ.update({'TTS':'chirp','TH_NORM':'1','CHIRP_VOICE':f'th-TH-Chirp3-HD-{v}','SOFT_FX':''})
    spec=importlib.util.spec_from_file_location(v,'tools/build.py'); b=importlib.util.module_from_spec(spec); sys.argv=['x']; spec.loader.exec_module(b)
    try: b.speak(NEW,f'docs/voice-test/8-chirp-{v}.mp3'); print(v,'engine',b.ENGINE)
    except Exception as e: print(v,'FAILED',str(e)[:200])
