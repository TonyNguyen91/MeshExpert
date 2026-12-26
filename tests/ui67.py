# Browser test (v1.26.0): Section view of the 3D workspace, Onshape style.
# - opening the panel goes straight to Snap; cut faces are closed and hatched, touching bodies in different directions
# - a click on a cut face shows its arrow: drag = move, click = other side, arcs / ball = turn
# - Exclude / Include bodies; Intersection: only the region the planes share is removed, each plane can be flipped
# - kept in the session file and per session tab; a session of an older version still opens
# Run: python3 ui67.py [path to index.html] [folder for screenshots]
import sys,os,struct,tempfile,math
from playwright.sync_api import sync_playwright
PAGE=sys.argv[1] if len(sys.argv)>1 and sys.argv[1] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[2] if len(sys.argv)>2 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
D=tempfile.mkdtemp()
def stl(name,tris):
    with open(D+'/'+name+'.stl','wb') as f:
        f.write(b'\0'*80+struct.pack('<I',len(tris)))
        for t in tris: f.write(struct.pack('<12fH',0,0,0,*[c for v in t for c in v],0))
def box(a,b,inv=False):
    P=[(x,y,z) for z in(a[2],b[2]) for y in(a[1],b[1]) for x in(a[0],b[0])]; T=[]
    for q in [(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)]: T+=[(P[q[0]],P[q[1]],P[q[2]]),(P[q[0]],P[q[2]],P[q[3]])]
    return [t[::-1] for t in T] if inv else T
stl('housing',box((0,0,0),(60,40,30))+box((4,4,4),(56,36,26),True)); stl('insert',box((4,4,4),(30,36,26))); stl('side',box((60,5,5),(80,35,25))); stl('core',box((30,10,8),(50,30,20)))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_context(viewport={'width':1600,'height':900},offline=True).new_page(); J=pg.evaluate; pg.set_default_timeout(20000)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type in('error','warning') and 'ReadPixels' not in m.text else None); pg.on('dialog',lambda d: d.accept())
    pg.goto('file://'+os.path.abspath(PAGE)); ok('Version 1.26.0',J("document.getElementById('appVer').textContent")=='v1.26.0')
    pg.set_input_files('#file',[D+'/%s.stl'%n for n in ['housing','insert','side','core']]); pg.wait_for_function("__mrt.S.bodies.length==4")
    J("document.getElementById('cAxes').checked=false")
    fr=lambda: J("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    at=lambda q: J("(q)=>{const s=__mrt.project(q),r=document.getElementById('gl').getBoundingClientRect();return [r.left+s[0],r.top+s[1]]}",list(q))
    scr=lambda s: J("(s)=>{const r=document.getElementById('gl').getBoundingClientRect();return [r.left+s[0],r.top+s[1]]}",s)
    cap=lambda q: J("(q)=>{const s=__mrt.project(q),h=__mrt.sec.capAt(s[0],s[1]);return h&&[h.i,__mrt.S.bodies.find(b=>b.uid===h.uid).name]}",list(q))
    sec=lambda e: J("(()=>{const s=__mrt.S.sec,p=s.planes;return %s})()"%e)
    def click(q): pg.mouse.click(*at(q)); fr()
    def drag(a,c):
        pg.mouse.move(*a); pg.mouse.down(); pg.mouse.move((a[0]+c[0])/2,(a[1]+c[1])/2); pg.mouse.move(*c); pg.mouse.up(); fr()
    def setv(i,v,ev='input'): J("([i,v,ev])=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event(ev))}",[i,v,ev]); fr()
    # the picture around a point: share of dark pixels, and the direction in which it changes least
    def patch(q,r=12):
        import io; from PIL import Image; import numpy as np
        x,y=at(q); im=np.asarray(Image.open(io.BytesIO(pg.screenshot(clip={'x':x-r,'y':y-r,'width':2*r,'height':2*r}))).convert('L')).astype(float)
        gy,gx=np.gradient(im); a=0.5*math.degrees(math.atan2(2*(gx*gy).sum(),(gx*gx-gy*gy).sum())); return float((im<im.max()*0.75).mean()),(a+90)%180,float(im.std())
    # ---------- Snap first
    ok('Snap is the first and default option',J("secAx.value=='pick'&&secAx.options[0].value=='pick'"))
    pg.click('#ribbon .popb[data-pop=section]'); fr(); ok('Opening the panel: Snap is waiting for a face',J("__mrt.S.tool")=='secpick' and not sec('s.on'))
    pg.mouse.move(*at((30,20,30))); fr(); click((30,20,30)); ok('Click a face: section on it, back to Select',sec('s.on&&p[0].n[2]>0.999&&Math.abs(p[0].d-30)<1e-6') and J("__mrt.S.tool")=='select')
    pg.keyboard.press('Escape'); setv('secPos',500); pg.mouse.move(700,850); fr(); ok('Position slider: half way',abs(sec('p[0].d')-15)<1e-6 and J("+secV.value")==15)
    # ---------- closed, hatched faces
    ok('Cut faces found under the mouse',[cap((2,20,15)),cap((15,20,15)),cap((45,20,15)),cap((70,20,15)),cap((53,33,15))]==[[0,'housing'],[0,'insert'],[0,'core'],[0,'side'],None],[cap((2,20,15)),cap((53,33,15))])
    k=J("__mrt.S.bodies.map(b=>__mrt.sec.hatch(b))"); ok('Touching bodies: different hatch',k[0]!=k[1] and k[0]!=k[2] and k[1]!=k[3] and k[0]!=k[3],k)
    A,B=patch((15,20,15)),patch((45,20,15)); d=abs(A[1]-B[1]); ok('... also on the screen: lines, in two directions',A[2]>10 and B[2]>10 and min(d,180-d)>15,(A,B))
    setv('secL_ink',0); C=patch((15,20,15)); ok('Hatch strength 0: plain colour',C[2]<2,C); setv('secL_ink',70)
    if SHOT: pg.screenshot(path=SHOT+'/standard.png')
    # ---------- the arrow
    pg.click('#pop_section .popx'); pg.keyboard.press('Escape'); fr(); ok('Panel closed: no arrow, section stays',J("__mrt.sec.giz().length")==0 and sec('s.on'))
    click((15,20,15)); g=J("__mrt.sec.giz()"); ok('Click on a cut face: its arrow, no body ticked',len(g)==1 and J("__mrt.S.sel.size")==0,len(g))
    if SHOT: pg.screenshot(path=SHOT+'/arrow.png')
    q,t=scr(g[0]['q']),scr(g[0]['tip']); m=[(q[0]+t[0])/2,(q[1]+t[1])/2]; e=at((0,0,5)); z=at((0,0,0)); drag(m,[m[0]+e[0]-z[0],m[1]+e[1]-z[1]]); ok('Drag the arrow: 5 mm up',abs(sec('p[0].d')-20)<0.15,sec('p[0].d'))
    g=J("__mrt.sec.giz()[0]"); q,t=scr(g['q']),scr(g['tip']); pg.mouse.click((q[0]+t[0])/2,(q[1]+t[1])/2); fr(); ok('Click the arrow: other side',sec('p[0].flip')==True and cap((2,20,20)) is None)
    g=J("__mrt.sec.giz()[0]"); q,t=scr(g['q']),scr(g['tip']); pg.mouse.click((q[0]+t[0])/2,(q[1]+t[1])/2); fr(); ok('... and back',sec('p[0].flip')==False)
    g=J("__mrt.sec.giz()[0]"); a=scr(g['arcs'][0][12]); c0=g['c']; drag(a,[a[0]+25,a[1]+10]); n=sec('p[0].n'); c1=J("__mrt.sec.giz()[0].c")
    ok('Drag an arc: the plane turns about the circle',5<math.degrees(math.acos(min(1,n[2])))<60 and max(abs(c0[i]-c1[i]) for i in range(3))<1e-6 and abs(sum(v*v for v in n)-1)<1e-9,n)
    g=J("__mrt.sec.giz()[0]"); a=scr(g['tip']); drag(a,[a[0]-30,a[1]+15]); n2=sec('p[0].n'); ok('Drag the ball: turns freely',sum(n[i]*n2[i] for i in range(3))<0.999,n2)
    if SHOT: pg.screenshot(path=SHOT+'/turned.png')
    pg.mouse.click(420,300); fr(); ok('Click on empty space: arrow gone',J("__mrt.sec.giz().length")==0)
    # ---------- sliders, axis
    pg.click('#ribbon .popb[data-pop=section]'); fr(); ok('Panel opened with a section on: no Snap',J("__mrt.S.tool")=='select')
    setv('secAx','z','change'); setv('secTu',30); ok('Tilt slider: 30 degrees',abs(sec('p[0].n[2]')-math.cos(math.radians(30)))<1e-6); setv('secTu',0); ok('... and back to 0',sec('p[0].n[2]')>1-1e-9)
    setv('secV','12','change'); ok('Position typed in mm',sec('p[0].d')==12)
    setv('secV','15','change')
    # ---------- Exclude / Include
    pg.click('#secItems'); click((45,20,15)); pg.keyboard.press('Escape'); fr()
    ok('Exclude: the picked body is whole again',sec('s.items.length')==1 and cap((45,20,15))is None and cap((15,20,15))==[0,'insert'] and 'core' in J("secItems.textContent"),J("secItems.textContent"))
    setv('secX','in','change'); ok('Include: only that body is cut',cap((45,20,15)) is None and cap((70,20,15)) is None)   # hidden under the whole housing
    if SHOT: pg.screenshot(path=SHOT+'/include.png')
    pg.click('#secItems button'); fr(); ok('Removed from the list: everything is cut',sec('s.items.length')==0 and cap((45,20,15))==[0,'core']); setv('secX','ex','change')
    # ---------- Intersection
    pg.click('#secInt'); pg.click('#secAdd'); ok('A new plane waits for a face and does not cut yet',sec('p.length==2&&p[1].wait&&s.cur==1') and J("__mrt.S.tool")=='secpick' and cap((15,20,15))==[0,'insert'])
    setv('secAx','y','change'); setv('secV','20','change'); r=[cap((15,30,15)),cap((15,20,20)),cap((70,20,20)),cap((70,30,15)),cap((70,12,15))]
    fl=lambda i: J("(i)=>document.querySelectorAll('#secList .secRow')[i].querySelector('button').click()",i)
    ok('Intersection: only behind y=20 and above z=15 is removed',r[3]==[0,'side'] and r[4] is None,r)
    fl(1); fr(); r=[cap((15,10,15)),cap((15,20,20)),cap((70,20,20)),cap((70,30,15)),cap((53,20,28))]
    ok('Second plane flipped: the notch is at the front, both planes show cut faces',r==[[0,'insert'],[1,'insert'],[1,'side'],[1,'side'],[1,'housing']],r)
    if SHOT: pg.screenshot(path=SHOT+'/intersection.png')
    pg.click('#secStd'); fr(); ok('Standard with two planes: everything in front of either is removed',cap((15,30,15))==[0,'insert'] and cap((15,20,10))==[1,'insert'] and cap((15,10,15))==[1,'insert'],[cap((15,30,15)),cap((15,20,10)),cap((15,10,15))]); pg.click('#secInt')
    # ---------- tabs and the session file
    st=lambda: J("JSON.stringify(__mrt.S.sec)"); s0=st(); pg.click('#sesTabs .add'); fr(); ok('New tab: no section, Snap again',not sec('s.on') and sec('p.length')==1 and J("secAx.value")=='pick')
    J("document.querySelectorAll('#sesTabs .tab, #sesTabs [data-i], #sesTabs > *')[0].click()"); fr(); ok('Back: the section as it was',st()==s0,'' if st()==s0 else (st(),s0))
    J("__mrt.S.sec.items.push(__mrt.S.bodies[3].uid)"); J("__mrt.sesRoundTrip()"); pg.wait_for_timeout(1000); s1=J("(()=>{const s=__mrt.S.sec;return [s.on,s.mode,s.planes.length,s.planes[1].flip,s.planes[1].d,s.items.length&&__mrt.S.bodies.find(b=>b.uid===s.items[0]).name]})()"); ok('Kept in the session file',s1==[True,'int',2,True,20,'core'],s1)
    ok('No page errors',not errs,errs); b.close()
print('ALL OK' if not fails else 'FAILS %d'%fails); sys.exit(1 if fails else 0)
