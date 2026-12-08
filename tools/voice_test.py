import subprocess, os, asyncio, edge_tts
T="สวัสดีครับ ผมพ่อหนุ่มหัวหยอง มาสรุปข่าวหุ้นวันนี้ครับ วันนี้มีสามเรื่องเด่น เรื่องแรก ซีพีออลล์ เจ้าของร้านเซเว่นอีเลฟเว่น ราคาประมาณห้าสิบเอ็ดบาท ถ้าอยากซื้อ รอราคาย่อลงมาก่อนครับ"
os.makedirs('docs/voice-test',exist_ok=True)
for name,rate,pitch in [('host-1','-5%','+0Hz'),('host-2','+0%','+8Hz'),('host-3','-10%','-4Hz')]:
    for k in range(3):
        try:
            asyncio.run(edge_tts.Communicate(T,'th-TH-NiwatNeural',rate=rate,pitch=pitch).save(f'docs/voice-test/{name}.mp3')); print('ok',name); break
        except Exception as e: print('fail',name,str(e)[:80])
