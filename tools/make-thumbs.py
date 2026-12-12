"""压缩照片并生成缩略图：大图最宽 960px（JPEG），小图 photos/thumb/<id>.jpg 最宽 240px。
在 fetch-photos.mjs 之后运行：python tools/make-thumbs.py
"""
import json
import os

from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PHOTOS = os.path.join(ROOT, 'photos')
THUMBS = os.path.join(PHOTOS, 'thumb')
META = os.path.join(ROOT, 'data', 'photos.json')

os.makedirs(THUMBS, exist_ok=True)
meta = json.load(open(META, encoding='utf-8'))

for sid, m in meta.items():
    src = os.path.join(PHOTOS, m['file'])
    if not os.path.exists(src):
        continue
    dst_name = f'{sid}.jpg'
    dst = os.path.join(PHOTOS, dst_name)
    thumb = os.path.join(THUMBS, dst_name)
    if m.get('optimized') and os.path.exists(thumb):
        continue
    img = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
    if img.width > 960:
        img = img.resize((960, round(img.height * 960 / img.width)), Image.LANCZOS)
    img.save(dst, 'JPEG', quality=82, optimize=True, progressive=True)
    if src != dst:
        os.remove(src)
    t = img.copy()
    t.thumbnail((240, 240), Image.LANCZOS)
    t.save(thumb, 'JPEG', quality=80, optimize=True)
    m['file'] = dst_name
    m['optimized'] = True

json.dump(meta, open(META, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('done', len(meta))
