"""
Generate high quality PWA icons for OmniChart Studio
"""
import os
from PIL import Image, ImageDraw, ImageFont

ICONS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web", "icons")
os.makedirs(ICONS_DIR, exist_ok=True)

# 1. Write icon.svg
svg_content = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0e1219"/>
      <stop offset="100%" stop-color="#07090d"/>
    </linearGradient>
    <linearGradient id="glow" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#3b82f6"/>
      <stop offset="50%" stop-color="#10b981"/>
      <stop offset="100%" stop-color="#f7931a"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="16" flood-color="#3b82f6" flood-opacity="0.35"/>
    </filter>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>
  <rect x="12" y="12" width="488" height="488" rx="100" fill="none" stroke="#232936" stroke-width="4"/>
  <!-- Candle 1 (Green) -->
  <line x1="120" y1="180" x2="120" y2="380" stroke="#10b981" stroke-width="6" stroke-linecap="round"/>
  <rect x="100" y="220" width="40" height="120" rx="6" fill="#10b981"/>
  <!-- Candle 2 (Orange/Red) -->
  <line x1="200" y1="210" x2="200" y2="410" stroke="#ef4444" stroke-width="6" stroke-linecap="round"/>
  <rect x="180" y="250" width="40" height="110" rx="6" fill="#ef4444"/>
  <!-- Candle 3 (Tall Green) -->
  <line x1="280" y1="120" x2="280" y2="340" stroke="#10b981" stroke-width="6" stroke-linecap="round"/>
  <rect x="260" y="160" width="40" height="130" rx="6" fill="#10b981"/>
  <!-- Lightning Bolt overlay -->
  <path d="M 380 90 L 290 260 L 370 260 L 270 430 L 440 230 L 350 230 Z" 
        fill="url(#glow)" filter="url(#shadow)" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/>
</svg>'''

svg_path = os.path.join(ICONS_DIR, "icon.svg")
with open(svg_path, "w", encoding="utf-8") as f:
    f.write(svg_content)

def draw_icon(size):
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)
    
    # Background rounded rect
    corner = int(size * 0.22)
    draw.rounded_rectangle([0, 0, size, size], radius=corner, fill=(14, 18, 25, 255), outline=(35, 41, 54, 255), width=max(2, size // 100))
    
    # Scale helper
    s = size / 512.0
    
    # Candle 1 (Bullish green)
    cx1 = int(120 * s)
    draw.line([(cx1, int(180 * s)), (cx1, int(380 * s))], fill=(16, 185, 129, 255), width=max(2, int(6 * s)))
    draw.rounded_rectangle([int(100 * s), int(220 * s), int(140 * s), int(340 * s)], radius=max(2, int(6 * s)), fill=(16, 185, 129, 255))
    
    # Candle 2 (Bearish red)
    cx2 = int(200 * s)
    draw.line([(cx2, int(210 * s)), (cx2, int(410 * s))], fill=(239, 68, 68, 255), width=max(2, int(6 * s)))
    draw.rounded_rectangle([int(180 * s), int(250 * s), int(220 * s), int(360 * s)], radius=max(2, int(6 * s)), fill=(239, 68, 68, 255))
    
    # Candle 3 (Bullish green)
    cx3 = int(280 * s)
    draw.line([(cx3, int(120 * s)), (cx3, int(340 * s))], fill=(16, 185, 129, 255), width=max(2, int(6 * s)))
    draw.rounded_rectangle([int(260 * s), int(160 * s), int(300 * s), int(290 * s)], radius=max(2, int(6 * s)), fill=(16, 185, 129, 255))
    
    # Lightning bolt polygon
    pts = [
        (int(380 * s), int(90 * s)),
        (int(290 * s), int(260 * s)),
        (int(370 * s), int(260 * s)),
        (int(270 * s), int(430 * s)),
        (int(440 * s), int(230 * s)),
        (int(350 * s), int(230 * s))
    ]
    draw.polygon(pts, fill=(247, 147, 26, 255), outline=(255, 255, 255, 255))
    return im

for sz, name in [(192, "icon-192.png"), (512, "icon-512.png"), (180, "apple-touch-icon.png")]:
    p = os.path.join(ICONS_DIR, name)
    icon = draw_icon(sz)
    icon.save(p, "PNG")

print("Generated PWA icons successfully in", ICONS_DIR)
