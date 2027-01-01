"""Genera los recursos de marca a partir de las imágenes oficiales (carpeta brand/). Solo recorta y reduce: no redibuja."""
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import numpy as np
from scipy import ndimage
S, O = 'brand/', 'public/'
logo = Image.open(S + 'logo-horizontal.png').convert('RGB')
comp = Image.open(S + 'composicion.png').convert('RGB')
movil = Image.open(S + 'fondo-movil.png').convert('RGB')

# Contorno interior de las cartas, en píxeles del logotipo original.
CARTAS = [[(228, 290), (460, 225), (530, 420), (300, 525)], [(505, 258), (577, 258), (555, 345), (525, 340)]]
def transparente(im):
    """Quita solo el fondo oscuro conectado con el borde; el interior de las cartas se conserva."""
    a = np.array(im).astype(float)
    luz = a.max(axis=2)
    lab, _ = ndimage.label(luz < 38)
    borde = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    # El interior de las dos cartas es oscuro a propósito: no es fondo.
    cartas = Image.new('L', im.size, 0)
    d = ImageDraw.Draw(cartas)
    for p in CARTAS: d.polygon([(x - 110, y - 180) for x, y in p], fill=255)
    fondo = np.isin(lab, list(borde)) & (np.array(cartas) == 0)
    orilla = ndimage.binary_dilation(fondo, iterations=2)
    alpha = np.where(fondo, 0, np.where(orilla, np.clip((luz - 35) / 70, 0, 1), 1))
    rgb = np.where((alpha > 0.05)[..., None], np.clip((a - 12 * (1 - alpha)[..., None]) / np.maximum(alpha, .05)[..., None], 0, 255), 0)
    out = Image.fromarray(np.dstack([rgb, alpha * 255]).astype('uint8'), 'RGBA')
    return out.crop(Image.fromarray((alpha > .5).astype('uint8') * 255).getbbox())

def ancho(im, w): return im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)

t = transparente(logo.crop((110, 180, 1690, 650)))
ancho(t, 1100).save(O + 'brand-logo.png', optimize=True)
ancho(t, 460).save(O + 'brand-logo-s.png', optimize=True)

# Icono: el símbolo sin texto de la composición oficial, recortado por su marco dorado.
m = np.array(comp.crop((30, 220, 470, 670))).astype(int)
dorado = (m[..., 0] > 140) & (m[..., 1] > 90) & (m[..., 2] < 120)
ys, xs = np.where(dorado)
cx, cy = (xs.min() + xs.max()) / 2 + 30, (ys.min() + ys.max()) / 2 + 220
lado = max(xs.max() - xs.min(), ys.max() - ys.min()) + 2
marco = comp.crop((round(cx - lado / 2), round(cy - lado / 2), round(cx + lado / 2), round(cy + lado / 2)))
masc = Image.new('L', marco.size, 0)
ImageDraw.Draw(masc).rounded_rectangle((0, 0, marco.width - 1, marco.height - 1), radius=round(marco.width * .22), fill=255)
NEGRO = (9, 9, 11)
def icono(px, escala):
    base = Image.new('RGB', (px, px), NEGRO)
    n = round(px * escala)
    base.paste(marco.resize((n, n), Image.LANCZOS), ((px - n) // 2,) * 2, masc.resize((n, n), Image.LANCZOS))
    return base
for n in (180, 192, 512): icono(n, .94).save(O + f'icon-{n}.png', optimize=True)
for n in (192, 512): icono(n, .68).save(O + f'icon-maskable-{n}.png', optimize=True)  # zona segura de Android
icono(64, 1).save(O + 'favicon-64.png', optimize=True)
icono(48, 1).save(O + 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])

# Fondo de móvil completo y sus dos arcos dorados como adorno.
movil.save(O + 'brand-fondo.jpg', quality=86, optimize=True, progressive=True)
movil.crop((0, 0, 941, 420)).save(O + 'brand-arco-sup.jpg', quality=80, optimize=True)
movil.crop((0, 1150, 941, 1672)).save(O + 'brand-arco-inf.jpg', quality=80, optimize=True)
# Vista previa al compartir el enlace.
ancho(logo, 1200).save(O + 'brand-social.jpg', quality=85, optimize=True)

# Pantallas de arranque de iPhone: logo centrado sobre el negro de la app.
PANTALLAS = [(750, 1334, 2), (828, 1792, 2), (1125, 2436, 3), (1170, 2532, 3), (1179, 2556, 3), (1206, 2622, 3), (1284, 2778, 3), (1290, 2796, 3), (1320, 2868, 3)]
for w, h, r in PANTALLAS:
    base = Image.new('RGB', (w, h), (8, 7, 11))
    l = ancho(t, round(w * .82))
    base.paste(l, ((w - l.width) // 2, (h - l.height) // 2), l)
    base.save(O + f'arranque-{w}x{h}.jpg', quality=82, optimize=True)
