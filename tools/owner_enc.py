#!/usr/bin/env python3
"""เข้ารหัสฟันธงฉบับเต็มของเจ้าของ แล้วใส่ใน docs/morning.json (ไฟล์สาธารณะ)
ใช้: OWNER_KEY=<กุญแจ> python3 tools/owner_enc.py <ไฟล์ข้อความ> <วันที่ YYYY-MM-DD> [docs/morning.json]
- มีไฟล์ json: เติม owner_enc + nonce ลงไฟล์นั้นให้เลย   - ไม่มี: พิมพ์ {"owner_enc","nonce"} เป็น JSON
nonce สุ่มใหม่ทุกครั้ง (audit 24 ธ.ค. 2569: เผยแพร่ซ้ำวันเดียวกันด้วย nonce เดิม = แกะข้อความได้) ห้ามใช้วันที่เป็น nonce เอง
บอท LINE ถอดด้วย ownerDecrypt_(owner_enc, nonce) (กุญแจเดียวกันใน Script property OWNER_KEY) — ห้าม commit กุญแจ"""
import base64, hashlib, json, os, secrets, sys

MAGIC = b'MOOYONG1\n'


def _xor(data, key, nonce):
    out = bytearray()
    for i in range(0, len(data), 32):
        blk = hashlib.sha256(f'{key}:{nonce}:{i // 32}'.encode('utf-8')).digest()
        out += bytes(b ^ k for b, k in zip(data[i:i + 32], blk))
    return bytes(out)


def enc(text, key, nonce):
    return base64.b64encode(_xor(MAGIC + text.encode('utf-8'), key, nonce)).decode()


def dec(b64, key, nonce):
    data = _xor(base64.b64decode(b64), key, nonce)
    return data[len(MAGIC):].decode('utf-8') if data.startswith(MAGIC) else ''


if __name__ == '__main__':
    key = os.environ.get('OWNER_KEY', '')
    if not key:
        sys.exit('ต้องตั้ง OWNER_KEY')
    text = open(sys.argv[1], encoding='utf-8').read()
    nonce = f'{sys.argv[2]}-{secrets.token_hex(8)}'
    res = {'owner_enc': enc(text, key, nonce), 'nonce': nonce}
    assert dec(res['owner_enc'], key, nonce) == text
    if len(sys.argv) > 3:
        with open(sys.argv[3], encoding='utf-8') as f:
            doc = json.load(f)
        doc.update(res)
        with open(sys.argv[3], 'w', encoding='utf-8') as f:
            json.dump(doc, f, ensure_ascii=False, indent=1)
        print('ใส่ owner_enc แล้ว nonce', nonce)
    else:
        print(json.dumps(res))
