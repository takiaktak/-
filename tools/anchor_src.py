def anchor(d,x,y):
    # cartoon boy presenter: curly black hair, navy 3-piece suit, tie, pocket square
    y=y-60
    d.rounded_rectangle([x-140,y+90,x+140,y+300],40,fill='#1d2f5c')                 # jacket
    d.polygon([(x-34,y+90),(x,y+175),(x+34,y+90)],fill='#ffffff')                      # shirt
    d.polygon([(x-12,y+95),(x+12,y+95),(x+16,y+170),(x,y+185),(x-16,y+170)],fill='#2b3f73')  # tie
    d.polygon([(x-34,y+90),(x-60,y+95),(x-10,y+230)],fill='#16244a'); d.polygon([(x+34,y+90),(x+60,y+95),(x+10,y+230)],fill='#16244a')  # lapels
    d.polygon([(x+70,y+150),(x+105,y+150),(x+95,y+165),(x+80,y+165)],fill='#f2f2f2')  # pocket square
    d.rectangle([x-22,y+45,x+22,y+95],fill='#e9c09a')                                    # neck
    d.ellipse([x-90,y-40,x-62,y+10],fill='#f1cba6'); d.ellipse([x+62,y-40,x+90,y+10],fill='#f1cba6')  # ears
    d.ellipse([x-75,y-95,x+75,y+75],fill='#f6d4b4')                                     # face
    for cx,cy,r in [(-60,-90,32),(-25,-112,34),(15,-115,34),(52,-95,32),(72,-60,24),(-75,-55,24),(-45,-75,26),(35,-80,26),(0,-90,28)]:
        d.ellipse([x+cx-r,y+cy-r,x+cx+r,y+cy+r],fill='#141414')                         # curly hair
    for dx in(-30,30):
        d.ellipse([x+dx-12,y-12,x+dx+12,y+14],fill='#2a1a12'); d.ellipse([x+dx-6,y-8,x+dx,y-2],fill='#fff')
        d.line([x+dx-14,y-26,x+dx+14,y-28],fill='#1a1a1a',width=4)
        d.ellipse([x+dx-16,y+26,x+dx+16,y+38],fill='#f5b7a5')
    d.arc([x-20,y+28,x+20,y+52],20,160,fill='#b5523b',width=4)                          # smile
    d.rectangle([x-200,y+240,x+200,y+290],fill='#0b2545'); d.text((x,y+265),ANCHOR_NAME,font=fs,fill='#ffd166',anchor='mm')
