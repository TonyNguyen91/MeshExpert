# Browser test (v1.33.0): Modify group of the Mesh Tools tab: Select mesh (src/msel.js) and Sculpt (src/sculpt.js).
# - selection: brush, box (visible only / through), lasso, smooth face, shell, Alt, grow / shrink / invert, its own Undo
# - commands: delete, split off, offset, smooth; one Undo step each
# - sculpt: every brush changes the ball under it, one stroke = one Undo step, Alt, Shift, symmetry, only inside the selection
# Run: python3 ui73.py [path to index.html] [folder for screenshots]
import sys,os,struct,math,tempfile
from playwright.sync_api import sync_playwright
PAGE=sys.argv[1] if len(sys.argv)>1 and sys.argv[1] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[2] if len(sys.argv)>2 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
TMP=tempfile.mkdtemp()
def stl(path,T):
    with open(path,'wb') as f:
        f.write(b'\0'*80+struct.pack('<I',len(T)))
        for t in T: f.write(struct.pack('<12fH',0,0,0,*t[0],*t[1],*t[2],0))
def ball(r=20,nu=200,nv=100):
    v=lambda j,i:(r*math.sin(math.pi*j/nv)*math.cos(2*math.pi*(i%nu)/nu) if 0<j<nv else 0.0,r*math.sin(math.pi*j/nv)*math.sin(2*math.pi*(i%nu)/nu) if 0<j<nv else 0.0,r*math.cos(math.pi*j/nv)); T=[]
    for j in range(nv):
        for i in range(nu):
            a,b,c,d=v(j,i),v(j+1,i),v(j+1,i+1),v(j,i+1)
            if j<nv-1: T.append((a,b,c))
            if j: T.append((a,c,d))
    return T
def box(s=20):
    q=[(x*s-s/2,y*s-s/2,z*s-s/2) for z in(0,1) for y in(0,1) for x in(0,1)]
    return [(q[a],q[b],q[c]) for a,b,c in((0,2,3),(0,3,1),(4,5,7),(4,7,6),(0,1,5),(0,5,4),(2,6,7),(2,7,3),(0,4,6),(0,6,2),(1,3,7),(1,7,5))]
stl(TMP+'/ball.stl',ball()); stl(TMP+'/box.stl',box())
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True); pg=ctx.new_page(); J=pg.evaluate
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type in('error','warning') and 'GL' in m.text and 'ReadPixels' not in m.text else None)
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.36.0',J("document.getElementById('appVer').textContent")=='v1.36.0')
    pg.click('#rtabs [data-tab=mesh]')
    ok('Modify group: Select mesh, Sculpt, Quick cut, Extrude to plane',J("[...document.querySelectorAll('#ribbon .rpage[data-page=mesh] .rgrp')].find(g=>g.querySelector('.rtitle').textContent=='Modify').querySelectorAll('.mtb').length")==4)
    pg.click('#ribbon .mtb[data-pop=msel]')
    for s in ('mselSec','scuSec'): ok('Every number has a slider: '+s,J("s=>[...document.querySelectorAll('#'+s+' input[type=number]')].every(n=>document.getElementById(n.id+'R').type=='range')",s))
    pg.set_input_files('#file',TMP+'/ball.stl'); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(500)
    bb=pg.locator('#gl').bounding_box(); cx,cy=bb['x']+bb['width']/2,bb['y']+bb['height']/2
    def setv(k,v): pg.fill('#'+k,str(v)); pg.dispatch_event('#'+k,'input')
    n=lambda: int(''.join(ch for ch in pg.inner_text('#msRes b') if ch.isdigit()))
    def drag(x0,y0,x1,y1,mod=None,steps=12):
        if mod: pg.keyboard.down(mod)
        pg.mouse.move(cx+x0,cy+y0); pg.mouse.down(); pg.mouse.move(cx+x1,cy+y1,steps=steps); pg.mouse.up()
        if mod: pg.keyboard.up(mod)
        pg.wait_for_timeout(250)
    R0=J("JSON.stringify(__mrt.S.bodies[0].geo.indices.length)"); all_=int(R0)//3
    mode=lambda m: pg.click('#mselSec .msm[data-m=%s]'%m)
    mode('brush'); drag(-60,0,60,0); n1=n(); ok('Brush selects',100<n1<all_/3,n1)
    if SHOT: pg.screenshot(path=SHOT+'/1-select.png')
    drag(-60,0,60,0,'Alt'); ok('Alt unselects',n()==0,n()); pg.click('#msUndo'); ok('Undo of the selection',n()==n1,n())
    pg.click('#msGrow'); g=n(); pg.click('#msShrink'); ok('Grow / shrink',g>n1 and n()<=g,(n1,g,n()))
    pg.click('#msInv'); i=n(); pg.click('#msInv'); ok('Invert',i+n()==all_); pg.click('#msClear'); ok('Clear',n()==0)
    mode('rect'); drag(-60,-60,60,60); v=n(); pg.click('#msClear'); pg.check('#msThru'); drag(-60,-60,60,60); t=n(); pg.uncheck('#msThru')
    ok('Box: visible side only, through: both sides',v>200 and 1.8<t/v<2.2,(v,t)); pg.click('#msClear')
    mode('lasso'); pg.mouse.move(cx-60,cy-60); pg.mouse.down()
    for q in ((60,-60),(60,60)): pg.mouse.move(cx+q[0],cy+q[1],steps=6)
    pg.mouse.up(); pg.wait_for_timeout(200); l=n(); ok('Lasso: a triangle is half the box',0.4<l/v<0.6,l); pg.click('#msClear')
    mode('shell'); pg.mouse.click(cx,cy); pg.wait_for_timeout(200); ok('Shell: all of it',n()==all_)
    pg.click('#msDel'); pg.wait_for_timeout(200); ok('Delete refuses to empty the body',J("__mrt.S.bodies[0].geo.indices.length/3")==all_); pg.click('#msClear')
    mode('rect'); drag(-60,-60,60,60); v=n(); U=J("document.getElementById('bUndo').disabled")
    J("window.__o=__mrt.S.bodies[0].geo.positions"); setv('msDist',1.5); setv('msSoft',2); pg.click('#msOff'); pg.wait_for_timeout(600)
    RAD="()=>{const P=__mrt.S.bodies[0].geo.positions;let hi=0,lo=99;for(let i=0;i<P.length;i+=3){const d=Math.hypot(P[i],P[i+1],P[i+2]);hi=Math.max(hi,d);lo=Math.min(lo,d)}return [hi,lo]}"
    q=J(RAD); ok('Offset 1.5 mm out, selection stays',abs(q[0]-21.5)<0.02 and n()==v,q)
    if SHOT: pg.screenshot(path=SHOT+'/2-offset.png')
    pg.click('#msSmo'); pg.wait_for_timeout(600); ok('Smooth lowers it',J(RAD)[0]<q[0],J(RAD))
    pg.click('#bUndo'); pg.click('#bUndo'); pg.wait_for_timeout(200); ok('Two Undo steps',J("__mrt.S.bodies[0].geo.positions===__o"))
    pg.click('#msSplit'); pg.wait_for_timeout(300); ok('Split off: new body, nothing lost',J("__mrt.S.bodies.map(b=>b.geo.indices.length/3)")==[all_-v,v]); pg.click('#bUndo'); pg.wait_for_timeout(200)
    pg.click('#bSelAll'); pg.mouse.move(cx,cy); pg.keyboard.press('Delete'); pg.wait_for_timeout(300)
    ok('Delete key takes the marked triangles, not the ticked body',J("__mrt.S.bodies.map(b=>b.geo.indices.length/3)")==[all_-v]); pg.click('#bUndo'); pg.wait_for_timeout(300)
    ok('Undo brings the triangles and their marks back',J("__mrt.S.bodies[0].geo.indices.length/3")==all_ and n()==v,n())
    # ---------- sculpt ----------
    pg.click('#pop_msel .popx'); pg.click('#ribbon .mtb[data-pop=scu]'); br=lambda k: None if J('k=>document.querySelector("#scuSec .scb[data-b="+k+"]").classList.contains("on")',k) else pg.click('#scuSec .scb[data-b=%s]'%k)
    J("window.__o=__mrt.S.bodies[0].geo.positions")
    D="""()=>{const P=__mrt.S.bodies[0].geo.positions,o=__o;let n=0,m=0,s=0;for(let i=0;i<P.length;i+=3){const d=Math.hypot(P[i]-o[i],P[i+1]-o[i+1],P[i+2]-o[i+2]);if(d>1e-6){n++;m=Math.max(m,d);s+=Math.hypot(P[i],P[i+1],P[i+2])-20}}return {n:n,m:m,s:s,fin:P.every(isFinite)}}"""
    back=lambda:(pg.click('#bUndo'),pg.wait_for_timeout(200))
    # the marked box limits the brush: triangles outside it never move
    br('standard'); drag(-150,0,150,0); d=J(D)
    out=J("""()=>{const P=__mrt.S.bodies[0].geo.positions;let n=0;for(let i=0;i<P.length;i+=3)if(P[i]!==__o[i]||P[i+1]!==__o[i+1]||P[i+2]!==__o[i+2])n++;return n}""")
    pg.select_option('#scUse','off'); back(); drag(-150,0,150,0); d2=J(D); ok('Only inside the selection: fewer vertices than without it',0<d['n']<0.8*d2['n'],(d['n'],d2['n'])); back()
    for k,sg in (('standard',1),('clay',1),('inflate',1),('crease',-1),('pinch',0),('flatten',-1),('smooth',-1),('move',0)):
        br(k); drag(-70,10,70,10); d=J(D)
        ok('Brush '+k,d['fin'] and 0<d['n']<all_/4 and d['m']>0.001 and (sg==0 or d['s']*sg>0),{a:round(c,3) for a,c in d.items() if a!='fin'})
        if SHOT: pg.screenshot(path=SHOT+'/3-%s.png'%k)
        back(); ok('... one Undo step',J("__mrt.S.bodies[0].geo.positions===__o||__mrt.S.bodies[0].geo.positions.every((v,i)=>v===__o[i])"))
    br('standard'); drag(-70,10,70,10,'Alt'); d=J(D); ok('Alt: in',d['s']<0,round(d['s'],2)); back()
    drag(-70,10,70,10,'Shift'); d=J(D); ok('Shift: Smooth',0<d['m']<0.2,round(d['m'],4)); back()
    # symmetry: the changed places have their mirror image. The front view looks along y, x to the right
    pg.keyboard.press('Shift+Digit1'); pg.wait_for_timeout(600); pg.select_option('#scSym','x')
    MIR="""()=>{const P=__mrt.S.bodies[0].geo.positions;let l=0,r=0;for(let i=0;i<P.length;i+=3){const d=Math.hypot(P[i]-__o[i],P[i+1]-__o[i+1],P[i+2]-__o[i+2]);if(__o[i]<-1e-3)l+=d;else if(__o[i]>1e-3)r+=d}return [l,r]}"""
    for k in ('clay','move'):
        br(k); drag(70,-40,130,40); q=J(MIR); ok('Symmetry X: '+k,q[0]>0.1 and abs(q[0]/q[1]-1)<0.03,q)
        if SHOT: pg.screenshot(path=SHOT+'/4-sym-%s.png'%k)
        if k=='move':
            from PIL import Image,ImageChops; import io
            clip={'x':cx-250,'y':cy-250,'width':500,'height':500}; pg.mouse.move(cx,bb['y']+bb['height']-60); pg.wait_for_timeout(300); s1=Image.open(io.BytesIO(pg.screenshot(clip=clip))).convert('RGB')
            J("(()=>{const g=__mrt.S.bodies[0].geo;g.gl=null;g.zs=null;})()"); pg.mouse.move(cx+5,bb['y']+bb['height']-62); pg.wait_for_timeout(500); s2=Image.open(io.BytesIO(pg.screenshot(clip=clip))).convert('RGB')
            bad=sum(ImageChops.difference(s1,s2).convert('L').histogram()[12:]); ok('Picture updated in place = drawn from scratch',bad<60,bad)
        back()
    pg.select_option('#scSym','off')
    U="()=>__mrt.S.bodies[0].geo.positions"; br('move'); pg.mouse.click(cx,cy); pg.wait_for_timeout(200)
    ok('A click with Move changes nothing',J("__mrt.S.bodies[0].geo.positions.every((v,i)=>v===__o[i])"))
    # only one mouse tool at a time
    pg.click('#ribbon .mtb[data-pop=smo]'); pg.click('#smBrush'); ok('Smooth brush puts Sculpt away',J("document.querySelectorAll('.scb.on').length")==0)
    J("document.querySelector('.scb[data-b=clay]').click()"); ok('... and the other way round',not J("document.getElementById('smBrush').classList.contains('on')")); pg.keyboard.press('Escape'); ok('Esc puts the brush away',J("document.querySelectorAll('.scb.on').length")==0); pg.click('#pop_smo .popx')
    # a coarse box: face selection works, sculpting says why it cannot
    pg.click('#bSelAll'); pg.keyboard.press('Escape'); pg.keyboard.press('Delete'); pg.wait_for_function("__mrt.S.bodies.length==0")
    pg.set_input_files('#file',TMP+'/box.stl'); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(500)
    br('clay'); drag(0,0,30,10); ok('Coarse mesh: Dynamesh is suggested','Dynamesh' in pg.inner_text('body'))
    pg.click('#ribbon .mtb[data-pop=msel]'); mode('face'); pg.mouse.click(cx+20,cy+20); pg.wait_for_timeout(200); ok('Smooth face on a box: its 2 triangles',n()==2,n())
    pg.click('#bEn'); ok('English',pg.inner_text('#msDel')=='Delete' and pg.inner_text('#mselSec .msm[data-m=rect]')=='Box'); pg.click('#bVi')
    ok('No page / WebGL errors',not errs,errs[:3])
    b.close()
print('FAILS %d'%fails if fails else 'ALL OK'); sys.exit(1 if fails else 0)
