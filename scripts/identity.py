# From repository root with fonttools and brotli installed.
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from pathlib import Path
import math as m
def typeface(text,x,y,size,font="unbounded",color="white",tracking=-.04):
 f=TTFont("public/fonts/"+font+("-latin.woff2" if text.isascii() else "-cyrillic.woff2"))
 gs=f.getGlyphSet(location={'wght':500})
 scale=size/f['head'].unitsPerEm
 out=''
 for c in text:
  if c==" ":
   x+=size*.34
   continue
  glyph=gs[f.getBestCmap()[ord(c)]]
  pen=SVGPathPen(gs); glyph.draw(pen)
  out+=f'<path fill="{color}" transform="translate({x:.2f} {y}) scale({scale} {-scale})" d="{pen.getCommands()}"/>'
  x+=(glyph.width*scale+tracking*size)
 return out
def write(file,body,w=240,h=240):
 Path('public/'+file+'.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{body}</svg>')
def iris(color,n=35):
 out=''
 for j in range(n):
  t=360*j/n
  out+=f'<ellipse cx="0" cy="-59" rx="24" ry="51" transform="rotate({t:.2f}) rotate(29 0 -59)" fill="none" stroke="{color}" stroke-width="2.4"/>'
 return out
blue='#2862ff'
star='<path d="M0 -25Q3 -3 25 0Q3 3 0 25Q-3 3 -25 0Q-3 -3 0 -25" fill="white"/>'
write('studio/target','<g transform="translate(120 120)">'+iris('white',26)+star+'</g>')
write('studio/apple','<g transform="translate(120 120)">'+''.join(f'<ellipse rx="{i}" ry="100" fill="none" stroke="{blue}" stroke-width="4" transform="rotate({35+i*.65})"/>' for i in range(12,102,6))+'</g>')
write('studio/bars',''.join(f'<rect x="{14+17*j}" y="{120-h}" rx="6" width="12" height="{h*2}" fill="{blue}"/>' for j in range(13) for h in [int(12+83*m.sin(j*.37)**2)]))
mark='<path fill="white" d="M684 235H712L528 510Q488 588 553 588H751L733 614H550Q460 614 404 700L345 790H317L382 691Q426 614 355 614H274L291 588H365Q446 588 509 497Z"/>'
bg='<defs><linearGradient id="blue" x2="0" y2="1"><stop stop-color="#003998"/><stop offset="1" stop-color="#010207"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#blue)"/>'
write('larpix',bg+mark,1024,1024)
body='<rect width="1440" height="640" fill="#060910"/><g transform="translate(800 0) scale(.625)">'+bg+mark+'</g>'
body+=typeface('Larpix',74,333,164)
body+=typeface('Твой личный помощник',86,440,42,'montserrat','#d2dcf8',-.02)
write('start',body,1440,640)
