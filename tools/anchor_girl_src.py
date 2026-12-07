def anchor(d,x,y):
    # หมูหยองเกิร์ล: original cartoon anchor, pig-ear headband, pastel pink blazer
    y=y-60
    d.ellipse([x-110,y-125,x+110,y+40],fill='#c98a5a'); d.rounded_rectangle([x-112,y-30,x+112,y+120],50,fill='#c98a5a')
    d.rounded_rectangle([x-140,y+90,x+140,y+300],40,fill='#f4a3b8'); d.polygon([(x-28,y+90),(x,y+160),(x+28,y+90)],fill='#fff')
    d.rectangle([x-24,y+40,x+24,y+95],fill='#efc7a8'); d.ellipse([x-78,y-95,x+78,y+75],fill='#f8dcc4')
    for dx in(-32,32):
        d.ellipse([x+dx-17,y-18,x+dx+17,y+22],fill='#3b2433'); d.ellipse([x+dx-11,y-10,x+dx+9,y+14],fill='#7a4a66')
        d.ellipse([x+dx-9,y-12,x+dx-1,y-4],fill='#fff'); d.ellipse([x+dx+3,y+6,x+dx+7,y+10],fill='#fff')
        d.arc([x+dx-20,y-24,x+dx+20,y+10],200,340,fill='#2a1820',width=4); d.arc([x+dx-16,y-48,x+dx+16,y-30],200,340,fill='#5a3a2a',width=3)
        d.ellipse([x+dx-18,y+28,x+dx+18,y+42],fill='#ffb3c6')
    d.chord([x-16,y+36,x+16,y+58],0,180,fill='#e0607e')
    d.chord([x-88,y-118,x+88,y-10],180,360,fill='#c98a5a')
    d.arc([x-95,y-135,x+95,y+20],200,340,fill='#ff6b9a',width=10)
    for s_ in(-1,1):  # pig ears: short, rounded, flopping outward
        cx=x+s_*78; cy=y-118
        d.ellipse([cx-30,cy-22,cx+30,cy+22],fill='#ff8fab',outline='#e0607e',width=3)
        d.ellipse([cx-16,cy-10,cx+16,cy+12],fill='#ffc2d1')
        d.polygon([(cx+s_*18,cy+14),(cx+s_*44,cy+34),(cx+s_*26,cy-4)],fill='#ff8fab')
    d.ellipse([x-14,y+108,x+14,y+130],fill='#ff8fab'); d.ellipse([x-6,y+115,x-2,y+121],fill='#c9405f'); d.ellipse([x+2,y+115,x+6,y+121],fill='#c9405f')
    d.rectangle([x-200,y+240,x+200,y+290],fill='#0b2545'); d.text((x-120,y+250),'หมูหยองเกิร์ล',font=fs,fill='#ffd166')
