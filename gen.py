import json, os
OUT="/tmp/pkw/assets/products"
os.makedirs(OUT, exist_ok=True)

def panda(cx, cy, s=1.0, fill="#111"):
    return f'''<g transform="translate({cx},{cy}) scale({s})">
<ellipse cx="0" cy="0" rx="26" ry="23" fill="{fill}"/>
<ellipse cx="-17" cy="-15" rx="10" ry="10" fill="{fill}"/>
<ellipse cx="17" cy="-15" rx="10" ry="10" fill="{fill}"/>
<ellipse cx="-9" cy="-2" rx="7" ry="8" fill="#fff"/>
<ellipse cx="9" cy="-2" rx="7" ry="8" fill="#fff"/>
<circle cx="-8" cy="-1" r="3.4" fill="{fill}"/>
<circle cx="8" cy="-1" r="3.4" fill="{fill}"/>
<ellipse cx="0" cy="9" rx="6" ry="4.4" fill="#fff"/>
<circle cx="0" cy="7.5" r="2.2" fill="{fill}"/>
</g>'''

def frame(bg="#FBF7F0"):
    return f'<rect width="800" height="800" fill="{bg}"/><circle cx="400" cy="400" r="300" fill="#fff" opacity="0.65"/><ellipse cx="400" cy="668" rx="190" ry="22" fill="#0e0e0e" opacity="0.07"/>'

GOLD="#C9A227"

def tshirt(c1,c2):
    return f'''<path d="M300 250 L360 215 Q400 245 440 215 L500 250 L560 300 L520 360 L490 340 L490 570 Q400 590 310 570 L310 340 L280 360 L240 300 Z" fill="{c1}" stroke="{c2}" stroke-width="3"/>
<path d="M360 215 Q400 258 440 215" fill="none" stroke="{GOLD}" stroke-width="4"/>
<path d="M310 560 Q400 580 490 560" fill="none" stroke="{GOLD}" stroke-width="3" stroke-dasharray="6 6" opacity="0.8"/>'''

def dress(c1,c2):
    return f'''<path d="M330 240 L370 215 Q400 240 430 215 L470 240 L500 330 L470 340 L520 600 Q400 640 280 600 L330 340 L300 330 Z" fill="{c1}" stroke="{c2}" stroke-width="3"/>
<path d="M330 340 Q400 360 470 340" fill="none" stroke="{GOLD}" stroke-width="4"/>
<circle cx="400" cy="330" r="9" fill="{GOLD}"/>'''

def pants(c1,c2):
    return f'''<path d="M320 230 L480 230 L470 300 L440 600 L400 600 L390 420 L370 600 L330 600 L300 300 Z" fill="{c1}" stroke="{c2}" stroke-width="3"/>
<rect x="318" y="240" width="164" height="26" rx="10" fill="{GOLD}" opacity="0.9"/>'''

def hoodie(c1,c2):
    return f'''<path d="M300 260 L355 220 Q400 250 445 220 L500 260 L565 320 L520 385 L492 362 L492 585 Q400 605 308 585 L308 362 L280 385 L235 320 Z" fill="{c1}" stroke="{c2}" stroke-width="3"/>
<path d="M355 220 Q400 300 445 220 Q400 200 355 220 Z" fill="{c2}" opacity="0.35"/>
<rect x="352" y="470" width="96" height="70" rx="14" fill="none" stroke="{GOLD}" stroke-width="3"/>
<circle cx="400" cy="330" r="10" fill="{GOLD}"/>'''

def onesie(c1,c2):
    return f'''<path d="M330 235 L370 210 Q400 235 430 210 L470 235 L515 300 L480 345 L460 325 L470 480 Q400 505 330 480 L340 325 L320 345 L285 300 Z" fill="{c1}" stroke="{c2}" stroke-width="3"/>
<path d="M330 480 Q400 505 470 480 L465 560 Q400 585 335 560 Z" fill="{c1}" stroke="{c2}" stroke-width="3"/>
<circle cx="352" cy="300" r="6" fill="{GOLD}"/><circle cx="448" cy="300" r="6" fill="{GOLD}"/>'''

def shoes(c1,c2):
    return f'''<path d="M250 470 Q250 400 320 400 L360 400 Q400 430 470 445 Q540 460 548 505 Q552 540 510 540 L285 540 Q250 540 250 470 Z" fill="{c1}" stroke="{c2}" stroke-width="3"/>
<path d="M255 505 L545 505" stroke="{GOLD}" stroke-width="6"/>
<path d="M320 410 Q345 445 380 455" stroke="#fff" stroke-width="6" fill="none" opacity="0.7"/>'''

def cap(c1,c2):
    return f'''<path d="M270 430 Q270 300 400 300 Q530 300 530 430 Z" fill="{c1}" stroke="{c2}" stroke-width="3"/>
<path d="M268 430 Q400 470 560 448 Q570 480 520 486 Q400 500 270 460 Z" fill="{c2}" opacity="0.85"/>
<circle cx="400" cy="360" r="12" fill="{GOLD}"/>'''

def bib(c1,c2):
    return f'''<path d="M340 250 Q400 300 460 250 L520 400 Q400 470 280 400 Z" fill="{c1}" stroke="{c2}" stroke-width="3"/>
<circle cx="400" cy="330" r="34" fill="#fff" opacity="0.9"/>'''

def socks(c1,c2):
    return f'''<path d="M330 280 L470 280 L470 480 Q470 560 400 560 Q330 560 330 480 Z" fill="{c1}" stroke="{c2}" stroke-width="3"/>
<rect x="330" y="280" width="140" height="34" fill="{GOLD}" opacity="0.9"/>'''

SHAPES={"tshirt":tshirt,"dress":dress,"pants":pants,"hoodie":hoodie,"onesie":onesie,"shoes":shoes,"cap":cap,"bib":bib,"socks":socks}

def make(pid, shape, color, accent, idx, label_ar, label_en):
    fn=SHAPES[shape]
    body = fn(color, accent)
    if idx==0:
        inner = body
        extra = ''
    elif idx==1:
        inner = f'<g transform="translate(400,410) scale(0.78) translate(-400,-410)">{body}</g><g transform="translate(400,660)">' + panda(0,0,0.7,GOLD) + '</g>'
        extra = ''
    else:
        inner = f'''<rect x="250" y="300" width="300" height="300" rx="28" fill="{color}" stroke="{accent}" stroke-width="3"/>
<g transform="translate(400,430)">''' + panda(0,0,1.4,GOLD) + f'''</g>
<text x="400" y="560" text-anchor="middle" font-family="Georgia,serif" font-size="26" fill="{GOLD}" letter-spacing="3">PANDA KIDS</text>'''
        extra = ''
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800">{frame()}{inner}{extra}</svg>'''
    open(f"{OUT}/{pid}-{idx}.svg","w").write(svg)

CATS=[("boys","ملابس أولاد","Boys"),("girls","ملابس بنات","Girls"),("newborn","ملابس حديثي الولادة","Newborn"),
("sets","أطقم خروج","Outfit sets"),("home","ملابس منزلية","Loungewear"),("pajamas","بيجامات","Pyjamas"),
("shoes","أحذية أطفال","Kids shoes"),("accessories","إكسسوارات أطفال","Accessories")]

P=[]
def add(pid, ar, en, cat, price, old, shape, color, accent, sizes, colors, badge, rating, rc, stock):
    P.append(dict(id=pid,name_ar=ar,name_en=en,cat=cat,price=price,oldPrice=old,
        sizes=sizes,colors=colors,badge=badge,rating=rating,ratingCount=rc,stock=stock,
        images=[f"assets/products/{pid}-{i}.svg" for i in range(3)],shape=shape,base=color))

G="#C9A227"; BK="#141414"; CR="#F3E9D2"; NV="#1B2A4A"; WH="#FFFFFF"
add("pk-b-01","تيشيرت أولاد قطن أوفر سايز","Boys Oversized Cotton Tee","boys",349,449,"tshirt",WH,BK,["2-3","4-5","6-7","8-9"],[("أبيض",WH),("أسود",BK),("ذهبي",G)],"offer",4.8,26,18)
add("pk-b-02","هودي أولاد بطبعة باندا","Boys Panda Hoodie","boys",649,None,"hoodie",BK,G,["4-5","6-7","8-9","10-11"],[("أسود",BK),("كريمي",CR)],"best",4.9,41,12)
add("pk-b-03","بنطلون أولاد جوجر","Boys Jogger Pants","boys",429,520,"pants",NV,CR,["2-3","4-5","6-7","8-9"],[("كحلي",NV),("أسود",BK)],"offer",4.6,14,25)
add("pk-b-04","طقم أولاد تيشيرت وشورت","Boys Tee & Shorts Set","boys",599,None,"tshirt",CR,BK,["2-3","4-5","6-7"],[("كريمي",CR),("أبيض",WH)],"new",4.7,9,20)
add("pk-g-01","فستان بنات تول مطرز","Girls Tulle Embroidered Dress","girls",899,1099,"dress",CR,G,["2-3","4-5","6-7","8-9"],[("كريمي",CR),("أسود",BK)],"offer",5.0,37,10)
add("pk-g-02","فستان بنات سواريه","Girls Occasion Dress","girls",1249,None,"dress",BK,G,["4-5","6-7","8-9","10-11"],[("أسود",BK),("ذهبي",G)],"best",4.9,22,8)
add("pk-g-03","طقم بنات توب وشorts","Girls Top & Skirt Set","girls",649,780,"dress",G,BK,["2-3","4-5","6-7"],[("ذهبي",G),("كريمي",CR)],"offer",4.6,18,16)
add("pk-g-04","فستان بنات قطن صيفي","Girls Cotton Summer Dress","girls",499,None,"dress",WH,G,["2-3","4-5","6-7","8-9"],[("أبيض",WH),("كريمي",CR)],"new",4.7,11,22)
add("pk-n-01","بادي حديثي الولادة 3 قطع","Newborn Bodysuit 3-Pack","newborn",549,699,"onesie",CR,G,["0-3","3-6","6-9"],[("كريمي",CR),("أبيض",WH)],"offer",4.8,29,30)
add("pk-n-02","طقم استقبال مولود","Newborn Welcome Set","newborn",949,None,"onesie",WH,G,["0-3","3-6"],[("أبيض",WH),("كريمي",CR)],"best",5.0,16,9)
add("pk-n-03","بيبي جروف كامل","Baby Sleep Gown","newborn",399,480,"onesie",NV,CR,["0-3","3-6","6-9"],[("كحلي",NV),("كريمي",CR)],"offer",4.5,8,24)
add("pk-n-04","مريلة قطن مطرزة","Embroidered Cotton Bib","newborn",149,None,"bib",CR,G,["مقاس واحد"],[("كريمي",CR),("أبيض",WH)],"new",4.6,12,40)
add("pk-s-01","طقم خروج أولاد 3 قطع","Boys 3-Piece Outfit Set","sets",1299,1599,"hoodie",NV,G,["4-5","6-7","8-9"],[("كحلي",NV),("أسود",BK)],"offer",4.9,33,7)
add("pk-s-02","طقم خروج بنات فخم","Girls Luxury Outfit Set","sets",1499,None,"dress",BK,G,["4-5","6-7","8-9","10-11"],[("أسود",BK),("ذهبي",G)],"best",5.0,19,6)
add("pk-s-03","طقم خروج رضع","Baby Coming-Home Set","sets",1099,None,"onesie",CR,G,["0-3","3-6","6-9"],[("كريمي",CR),("أبيض",WH)],"new",4.8,7,11)
add("pk-h-01","طقم منزلي أولاد قطن","Boys Cotton Home Set","home",499,620,"tshirt",CR,NV,["2-3","4-5","6-7","8-9"],[("كريمي",CR),("كحلي",NV)],"offer",4.5,15,26)
add("pk-h-02","روب حمام أطفال","Kids Bath Robe","home",699,None,"hoodie",WH,G,["2-3","4-5","6-7"],[("أبيض",WH),("كريمي",CR)],"new",4.7,6,13)
add("pk-p-01","بيجامة أولاد باندا","Boys Panda Pyjama","pajamas",459,560,"tshirt",NV,CR,["2-3","4-5","6-7","8-9"],[("كحلي",NV),("أسود",BK)],"offer",4.8,24,20)
add("pk-p-02","بيجامة بنات ساتان","Girls Satin Pyjama","pajamas",649,None,"pants",BK,G,["4-5","6-7","8-9"],[("أسود",BK),("ذهبي",G)],"best",4.9,17,14)
add("pk-p-03","بيجامة رضع بقدم","Baby Footed Pyjama","pajamas",399,470,"onesie",CR,G,["0-3","3-6","6-9"],[("كريمي",CR),("أبيض",WH)],"offer",4.6,10,28)
add("pk-sh-01","سنيكرز أطفال أبيض","Kids White Sneakers","shoes",849,999,"shoes",WH,BK,["24","26","28","30","32"],[("أبيض",WH),("أسود",BK)],"offer",4.7,21,15)
add("pk-sh-02","حذاء بنات ذهبي","Girls Gold Flats","shoes",749,None,"shoes",G,BK,["24","26","28","30"],[("ذهبي",G)],"new",4.8,9,12)
add("pk-ac-01","كاب باندا أطفال","Kids Panda Cap","accessories",249,320,"cap",BK,G,["مقاس واحد"],[("أسود",BK),("كريمي",CR)],"offer",4.6,13,35)
add("pk-ac-02","جوارب باندا 3 أزواج","Panda Socks 3-Pack","accessories",199,None,"socks",CR,G,["2-3","4-5","6-7"],[("كريمي",CR),("أسود",BK)],"new",4.5,8,45)

for p in P:
    for i in range(3):
        make(p["id"], p["shape"], p["base"], G if p["base"]!=G else BK, i, p["name_ar"], p["name_en"])
    p.pop("shape"); p.pop("base")
    p["colors"]=[{"name_ar":c[0],"hex":c[1]} for c in p["colors"]]

cats=[{"id":c[0],"name_ar":c[1],"name_en":c[2],"order":i} for i,c in enumerate(CATS)]
settings={"id":"main","store_ar":"باندا لملابس الأطفال","store_en":"Panda Kids Wear","tagline_ar":"أناقتهم تبدأ من هنا 🐼","tagline_en":"Their style starts here 🐼","whatsapp":"","phone":"","email":"","shipping":60,"freeOver":1500,"currency":"EGP","announce_ar":"توصيل لكل المحافظات — الدفع عند الاستلام متاح","announce_en":"Delivery to all governorates — cash on delivery available"}
json.dump({"categories":cats,"products":P,"settings":settings}, open("/tmp/pkw/data/seed.json","w"), ensure_ascii=False, indent=1)
print("products",len(P),"images",len(os.listdir(OUT)))
