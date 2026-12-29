#!/usr/bin/env python3
# Recorta as placas de uma foto de rua e lê o texto de cada uma.
# Entrada: a foto (JPEG) no stdin; as caixas em JSON no 1º argumento,
# [[x0, y0, x1, y1], ...] em fração da foto. Saída: JSON com um texto por caixa.
#
# Leitor principal: RapidOCR (modelo de texto de cena, roda no processador), se
# estiver instalado no Python que roda este arquivo (ver LEIA-ME: /opt/observatorio-ocr).
# Reserva: Tesseract em português. Nos dois, só ficam as palavras lidas com
# confiança de 60% ou mais: o resto é ruído de fachada.
import csv, io, json, subprocess, sys
from PIL import Image, ImageFilter, ImageOps

CONFIANCA = 0.6

try:
    import numpy as np
    from rapidocr_onnxruntime import RapidOCR
    _rapid = RapidOCR()
except Exception:
    _rapid = None

def com_rapid(img):
    saida, _ = _rapid(np.array(img.convert('RGB')))
    return ' '.join(txt for _, txt, conf in (saida or []) if float(conf) >= CONFIANCA)

def com_tesseract(img):
    img = img.filter(ImageFilter.UnsharpMask(2, 150, 3))
    buf = io.BytesIO(); img.save(buf, 'PNG')
    palavras = []
    for psm in ('6', '11'):
        r = subprocess.run(['tesseract', '-', '-', '-l', 'por', '--psm', psm, 'tsv'], input=buf.getvalue(), capture_output=True, timeout=30)
        for lin in csv.DictReader(io.StringIO(r.stdout.decode('utf-8', 'replace')), delimiter='\t', quoting=csv.QUOTE_NONE):
            try: conf = float(lin['conf'])
            except (TypeError, ValueError): continue
            p = (lin.get('text') or '').strip()
            if p and conf >= CONFIANCA * 100: palavras.append(p)
    return ' '.join(palavras)

def main():
    caixas = json.loads(sys.argv[1])
    foto = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('L')
    W, H = foto.size
    ler = com_rapid if _rapid else com_tesseract
    textos = []
    for x0, y0, x1, y1 in caixas[:12]:
        px, py = (x1 - x0) * 0.08, (y1 - y0) * 0.15
        box = (max(0, int((x0 - px) * W)), max(0, int((y0 - py) * H)), min(W, int((x1 + px) * W)), min(H, int((y1 + py) * H)))
        if box[2] - box[0] < 20 or box[3] - box[1] < 10:
            textos.append('')
            continue
        rec = foto.crop(box)
        esc = max(1.0, min(6.0, 160 / rec.height))
        rec = ImageOps.autocontrast(rec.resize((int(rec.width * esc), int(rec.height * esc)), Image.LANCZOS))
        try: textos.append(ler(rec))
        except Exception: textos.append('')
    json.dump(textos, sys.stdout, ensure_ascii=False)

main()
