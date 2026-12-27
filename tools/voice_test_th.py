# 27 Dec 2026: user wants a native Thai accent. Try open Thai male TTS models (Hugging Face) on the runner.
import os, sys, subprocess, importlib.util, torch, scipy.io.wavfile as wf
from transformers import VitsModel, AutoTokenizer
sys.argv=['x']; spec=importlib.util.spec_from_file_location('b','tools/build.py'); b=importlib.util.module_from_spec(spec); spec.loader.exec_module(b)
NEW=("สวัสดีครับทุกคน ผมพ่อหนุ่มหัวหยองเองครับ | วันอาทิตย์แบบนี้ พักผ่อนกันอยู่ใช่ไหมครับ | งั้นเรามาคุยเรื่องหุ้นกันสบายๆ นะ | "
     "ตัวที่ผมแอบจับตาอยู่ ก็คือ KCE ครับ | บริษัทนี้ทำแผงวงจรไฟฟ้า ที่อยู่ในรถยนต์นั่นแหละ | ราคาปิดล่าสุด 60.75 บาท | "
     "กราฟยังขึ้นอยู่นะครับ แต่แรงยังไม่ค่อยมี | เพราะฉะนั้น ไม่ต้องรีบ | พรุ่งนี้ลองดูก่อนว่า ยืนเหนือ 60 บาทได้ไหม | "
     "ส่วนจุดตัดขาดทุนอ้างอิง อยู่ที่ 56.55 บาท และเป้าแรก 69.14 บาทครับ")
sents=[b.normalize_th(x.strip()).replace('ๆ','') for x in NEW.split('|')]
os.makedirs('docs/voice-test',exist_ok=True)
for name,repo,rate in [('5-th-narrator','VIZINTZOR/MMS-TTS-THAI-MALE-NARRATOR',1.0),('6-th-male-v2','VIZINTZOR/MMS-TTS-THAI-MALEV2',1.0),('7-th-male-v1','VIZINTZOR/MMS-TTS-THAI-MALEV1',1.0)]:
    try:
        m=VitsModel.from_pretrained(repo); tok=AutoTokenizer.from_pretrained(repo); m.speaking_rate=rate; m.noise_scale=0.667
        sr=m.config.sampling_rate; parts=[]
        for k,s in enumerate(sents):
            with torch.no_grad(): w=m(**tok(s,return_tensors='pt')).waveform[0].numpy()
            f=f'/tmp/{name}-{k}.wav'; wf.write(f,sr,w); parts.append(f)
        args=['ffmpeg','-y','-loglevel','error']
        for f in parts: args+=['-i',f]
        flt=''.join(f'[{k}:a]aresample=24000,apad=pad_dur=0.35[a{k}];' for k in range(len(parts)))+''.join(f'[a{k}]' for k in range(len(parts)))+f'concat=n={len(parts)}:v=0:a=1,loudnorm=I=-18[o]'
        subprocess.run(args+['-filter_complex',flt,'-map','[o]','-b:a','128k',f'docs/voice-test/{name}.mp3'],check=True); print(name,'ok')
    except Exception as e: print(name,'FAILED',str(e)[:300])
