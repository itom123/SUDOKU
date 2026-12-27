# python tools/sheet.py out.png a.png b.png ...: pictures side by side
import sys
from PIL import Image
ims = [Image.open(f).convert('RGB') for f in sys.argv[2:]]
o = Image.new('RGB', (sum(i.width for i in ims) + 24 * (len(ims) + 1), max(i.height for i in ims) + 48), (150, 150, 150))
x = 24
for i in ims: o.paste(i, (x, 24)); x += i.width + 24
o.save(sys.argv[1])
