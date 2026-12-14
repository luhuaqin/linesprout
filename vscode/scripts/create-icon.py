"""Render the original LineSprout geometric mark; requires Pillow only to regenerate."""
from pathlib import Path
from PIL import Image, ImageDraw

scale = 4
image = Image.new("RGB", (256 * scale, 256 * scale), "#112522")
draw = ImageDraw.Draw(image)

def line(points, fill, width):
    draw.line([(x * scale, y * scale) for x, y in points], fill=fill, width=width * scale, joint="curve")
    for x, y in (points[0], points[-1]):
        r = width * scale / 2
        draw.ellipse((x * scale - r, y * scale - r, x * scale + r, y * scale + r), fill=fill)

line([(48, 83), (100, 83)], "#E6F3E9", 13)
line([(48, 128), (119, 128)], "#E6F3E9", 13)
line([(48, 173), (88, 173)], "#E6F3E9", 13)
line([(154, 181), (154, 113)], "#A6EEB3", 12)
draw.polygon([(154*scale, 128*scale), (129*scale, 116*scale), (119*scale, 89*scale), (144*scale, 94*scale), (160*scale, 115*scale)], fill="#64D5AA")
draw.polygon([(154*scale, 111*scale), (160*scale, 77*scale), (193*scale, 59*scale), (196*scale, 88*scale), (177*scale, 107*scale)], fill="#BDF77B")
line([(132, 184), (181, 184)], "#A6EEB3", 8)
target = Path(__file__).resolve().parents[1] / "media" / "icon.png"
target.parent.mkdir(exist_ok=True)
image.resize((256, 256), Image.Resampling.LANCZOS).save(target)
print(target)
