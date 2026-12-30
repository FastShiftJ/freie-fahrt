# Legt neben jede Textur eine .js-Fassung, falls der Browser Bilddateien nicht auslesen darf (file:// oder abgeschotteter Rahmen).
import base64, glob, os
for p in glob.glob(os.path.join(os.path.dirname(__file__), '../tex/*.*')):
    if p.endswith('.js'): continue
    n = os.path.basename(p); m = 'image/webp' if n.endswith('webp') else 'image/jpeg'
    open(p + '.js', 'w').write(f'(window.TEX||={{}})["{n}"]="data:{m};base64,{base64.b64encode(open(p, "rb").read()).decode()}";\n')
