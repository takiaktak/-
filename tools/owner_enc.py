#!/usr/bin/env python3
"""เข้ารหัสฟันธงฉบับเต็มของเจ้าของ ก่อนใส่ใน docs/morning.json (ไฟล์สาธารณะ)
ใช้: OWNER_KEY=<กุญแจ> python3 tools/owner_enc.py <ไฟล์ข้อความ> <nonce=วันที่ YYYY-MM-DD>  → พิมพ์ base64
บอท LINE ถอดด้วย ownerDecrypt_ (กุญแจเดียวกันใน Script property OWNER_KEY) — ห้าม commit กุญแจ"""
import base64, hashlib, os, sys

def enc(text, key, nonce):
    data = ('MOOYONG1\n' + text).encode('utf-8')
    out = bytearray()
    for i in range(0, len(data), 32):
        blk = hashlib.sha256(f'{key}:{nonce}:{i // 32}'.encode('utf-8')).digest()
        out += bytes(b ^ k for b, k in zip(data[i:i + 32], blk))
    return base64.b64encode(bytes(out)).decode()

dec = enc  # XOR stream: same op (without prefix handling)

if __name__ == '__main__':
    key = os.environ.get('OWNER_KEY', '')
    if not key:
        sys.exit('ต้องตั้ง OWNER_KEY')
    print(enc(open(sys.argv[1], encoding='utf-8').read(), key, sys.argv[2]))
