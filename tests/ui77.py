# Browser test (v1.36.0): Distance / Angle made new (src/meas.js).
# - points, edges, round edges, cylinders, planes light up under the mouse; the result follows the mouse before the second click
# - nearest / centre / farthest, supplement, X Y Z steps; where nothing is caught: point, line, plane, circle, fitted plane by hand
# Run: python3 ui77.py [path to index.html] [folder for screenshots]
import sys,os,struct,math,tempfile
from playwright.sync_api import sync_playwright
PAGE=sys.argv[1] if len(sys.argv)>1 and sys.argv[1] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[2] if len(sys.argv)>2 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
TMP=tempfile.mkdtemp(); C,S_=math.cos,math.sin; TT=2*math.pi
def stl(name,T):
    with open(TMP+'/'+name,'wb') as f:
        f.write(b'\0'*80+struct.pack('<I',len(T)))
        for t in T: f.write(struct.pack('<12fH',0,0,0,*t[0],*t[1],*t[2],0))
def plate(cx,r,h,s=20,n=64):                                  # square plate with a round hole through it
    def o(i,z): a=TT*(i%n)/n; k=s/max(abs(C(a)),abs(S_(a))); return (round(cx+k*C(a),6),round(k*S_(a),6),z)
    def c(i,z): a=TT*(i%n)/n; return (cx+r*C(a),r*S_(a),z)
    T=[]
    for i in range(n):
        j=i+1
        T+=[(c(i,h),o(i,h),o(j,h)),(c(i,h),o(j,h),c(j,h)),(c(i,0),o(j,0),o(i,0)),(c(i,0),c(j,0),o(j,0)),(o(i,0),o(j,0),o(j,h)),(o(i,0),o(j,h),o(i,h)),(c(i,0),c(j,h),c(j,0)),(c(i,0),c(i,h),c(j,h))]
    return T
stl('a.stl',plate(0,8,10)); stl('b.stl',plate(60,5,10))
W=math.tan(math.radians(30))*30; a,b,c,d,e,f=(100,-15,0),(130,-15,0),(100,-15,W),(100,15,0),(130,15,0),(100,15,W)   # wedge, 30 degrees at the X=130 edge
stl('wedge.stl',[(a,b,c),(d,f,e),(a,d,e),(a,e,b),(b,e,f),(b,f,c),(a,c,f),(a,f,d)])
def dome(u,v): x,y=(u-.5)*40,(v-.5)*40; return (x,y+60,14-x*x/60-y*y/90-.4*S_(x/3)*C(y/4))
g=lambda i,j: dome(i/50,j/50)
stl('dome.stl',[t for j in range(50) for i in range(50) for t in ((g(i,j),g(i+1,j),g(i+1,j+1)),(g(i,j),g(i+1,j+1),g(i,j+1)))])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_context(viewport={'width':1600,'height':900},offline=True).new_page(); J=pg.evaluate
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('file://'+os.path.abspath(PAGE)); ok('Version 1.36.0',J("document.getElementById('appVer').textContent")=='v1.36.0')
    pg.set_input_files('#file',[TMP+'/'+n for n in('a.stl','b.stl','wedge.stl','dome.stl')]); pg.wait_for_function("__mrt.S.bodies.length==4"); pg.wait_for_timeout(500)
    J("(()=>{const e=document.getElementById('cInfo');if(e&&e.checked!==false)e.click();})()")
    def scr(q): return J("(q)=>{const c=__mrt.cam(),H=document.getElementById('gl').clientHeight,d=[0,1,2].map(k=>q[k]-c.target[k]),R=c.R,x=R[0]*d[0]+R[1]*d[1]+R[2]*d[2],y=R[3]*d[0]+R[4]*d[1]+R[5]*d[2],r=document.getElementById('gl').getBoundingClientRect();return [r.left+c.x+(x/(c.zoom*c.w/H)+1)/2*c.w,r.top+(1-y/c.zoom)/2*H]}",list(q))
    J("(()=>{const c=__mrt.cam();c.target=[62,15,5];c.zoom=52;})()"); pg.wait_for_timeout(200)
    def shot(n):
        if SHOT: pg.screenshot(path=SHOT+'/'+n+'.png')
    def over(q,dx=0,dy=0): x,y=scr(q); pg.mouse.move(x+dx-2,y+dy); pg.mouse.move(x+dx,y+dy); pg.wait_for_timeout(120); return J("(()=>{const h=__mrt.mz.hov;return h&&{k:h.kind,s:h.sub,t:h.text,p:h.p,r:h.r,free:!!h.free,tris:h.tris?h.tris.length:0}})()")
    def click(q,dx=0,dy=0): r=over(q,dx,dy); pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(150); return r
    def last(): return J("__mrt.S.measures.at(-1)")
    def nm(): return J("__mrt.S.measures.length")
    def hide(): J("__mrt.S.measures.forEach(m=>m.lo=[-4000,-4000])"); pg.wait_for_timeout(120)     # callouts out of the way
    prev=lambda: J("__mrt.mz.prev")
    hit=lambda: J("[...document.querySelectorAll('#mzChips .hit')].map(b=>b.dataset.mzt).join()")
    def near(x,y,t=1e-3): return x is not None and abs(x-y)<t
    w=J("(()=>{const R=__mrt.cam().R;return [R[6],R[7],R[8]]})()")
    pg.click('[data-tool=dist]')
    ok('Every number has a slider',J("[...document.querySelectorAll('#mzOpt2 input[type=number]')].length==4&&[...document.querySelectorAll('#mzOpt2 input[type=number]')].every(n=>document.getElementById(n.id+'R').type=='range')"))
    # ---- what lights up ----
    top=(-14,-14,10)
    def hot(): return J("(()=>{const c=document.getElementById('ov'),x=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<x.length;i+=4)if(x[i]>245&&x[i+1]>215&&x[i+1]<235&&x[i+2]>60&&x[i+2]<90&&x[i+3]>240)n++;return n})()")
    h=over(top); ok('Plane lights up: face tinted, chip lit',h['k']=='plane' and h['tris']==128 and hit()=='plane' and hot()>200,h); shot('hover-plane')
    rim=lambda cx,r,a=-.8,z=10:(cx+r*C(a),r*S_(a),z)
    h=over(rim(0,8)); ok('Round edge: Radius, R 8',h['k']=='edge' and h['s']=='arc' and near(h['r'],8) and hit()=='radius',h)
    h=over((0,0,10)); ok('Centre of the hole, over empty space',h and h['k']=='point' and near(math.dist(h['p'],(0,0,10)),0) and hit()=='point',h)
    h=over((20,-20,10)); ok('Corner',h['k']=='point' and near(math.dist(h['p'],(20,-20,10)),0),h)
    mid=(0,-20,10); h=over(mid); ok('Middle of an edge, first pick: the whole edge',h['k']=='edge' and h['s']=='line',h)
    h=over((10,-20,10)); ok('Straight edge',h['k']=='edge' and h['s']=='line' and hit()=='edge',h)
    # ---- circle to circle ----
    n0=nm(); click(rim(0,8)); ok('One edge alone: its length',last()['type']=='len' and near(last()['v'],TT*8,.03)); hide()
    over(rim(60,5)); q=prev(); ok('Result shown before the second click',q and q['type']=='dist' and nm()==n0+1 and pg.inner_text('#measPanel .mzVal').startswith('60'),pg.inner_text('#measPanel .mzVal')); shot('preview-dist')
    click(rim(60,5)); m=last(); d=lambda s: math.dist(*s)
    ok('Hole to hole: centres 60, nearest 47, farthest 73',nm()==n0+1 and m['show']=='cen' and near(d(m['cd']),60) and near(m['v'],47) and near(d(m['mx']),73),[d(m['cd']),m['v'],d(m['mx'])])
    ok('Both stay lit after the click',J("__mrt.mz.last.length")==2); pg.mouse.move(700,860); pg.wait_for_timeout(150); shot('hole-to-hole')
    pg.click('#measPanel [data-show=min]'); ok('Nearest chosen in the panel',pg.inner_text('#measPanel .mzVal').startswith('47') and '47' in pg.inner_text('#measList'))
    pg.click('#bUndo'); pg.wait_for_timeout(150); ok('One Undo takes it away',nm()==n0,nm())
    # ---- cylinders, planes ----
    pg.click('[data-tool=dist]'); az=math.atan2(w[1],w[0])+math.pi+.35
    wall=lambda cx,r:(cx+r*C(az),r*S_(az),6)
    h=click(wall(0,8)); click(wall(60,5)); m=last(); ok('Cylinder to cylinder: axes 60, walls 47 and 73',h['k']=='cyl' and near(m['v'],60,.02) and near(d(m['mn']),47,.05) and near(d(m['mx']),73,.05),[h,m and m['v']]); hide()
    click(top); click((46,-14,10)); ok('Two faces at the same height: 0',near(last()['v'],0)); hide()
    click((20,-20,10)); h=over(mid); ok('Second pick: the midpoint',h['k']=='point' and near(math.dist(h['p'],mid),0),h); over((40,20,10)); q=prev(); shot('xyz'); click((40,20,10)); m=last(); ok('Corner to corner, steps 20 and 40',near(m['v'],math.hypot(20,40)) and near(m['d'][0],20) and near(m['d'][1],40),m['d']); hide()
    # ---- angle ----
    pg.click('[data-tool=angle]'); sl=(115,0,W/2); bot=(130,-10,0)
    h=click(sl); ok('Slope of the wedge is a plane',h['k']=='plane',h)
    h=over((20,-20,10)); ok('Waiting for a second side: corners are not caught',not h or h['k']!='point' or h['free'],h)
    over((46,-14,10)); q=prev(); ok('Angle follows the mouse',q and q['type']=='angle',q and q['v'])
    click((46,-14,10)); m=last(); v=m['v']; ok('Slope to a level face: 30 or 150 degrees',near(v,30,.01) or near(v,150,.01),v); hide(); pg.mouse.move(700,860); pg.wait_for_timeout(150); shot('angle')
    pg.click('#measPanel [data-flip]'); m=last(); ok('Supplement',near(m['v'],180-v,.01)); u=[[m['pts'][i][k]-m['pts'][1][k] for k in range(3)] for i in(0,2)]
    ok('Drawing agrees with the number',near(math.degrees(math.acos(sum(x*y for x,y in zip(*u))/math.hypot(*u[0])/math.hypot(*u[1]))),180-v,.01))
    click((105,-15,W*25/30)); click((120,-15,0)); v=last()['v']; ok('Two edges that meet: 30 degrees',near(v,30,.01),v); hide()
    for q in((20,-20,10),(-20,-20,10),(-20,20,10)): click(q)
    ok('3 points: 90 degrees',near(last()['v'],90,1e-4),last()['v']); hide()
    # ---- nothing caught: by hand ----
    pg.click('[data-tool=dist]'); D=lambda x,y:(x,60+y,14-x*x/60-y*y/90-.4*S_(x/3)*C(y/4)); n0=nm(); J("(()=>{const c=__mrt.cam();c.target=[20,25,5];})()"); pg.wait_for_timeout(150)
    h=click(D(3,2)); ok('Freeform: nothing caught, the menu opens',h['free'] and pg.is_visible('#mzAsk') and nm()==n0,h); shot('menu')
    pg.click('#mzAsk [data-mzm=point]'); pg.wait_for_timeout(120); ok('Point there',J("__mrt.S.tmp.length")==1 and not pg.is_visible('#mzAsk'))
    pg.keyboard.press('Escape'); ok('Esc drops the pick, the tool stays',J("__mrt.S.tmp.length")==0 and J("__mrt.S.tool")=='dist')
    click(D(3,2)); pg.click('#mzAsk [data-mzm=fit]'); pg.wait_for_timeout(150); e=J("(()=>{const e=__mrt.S.tmp[0].e;return [e.kind,e.n,e.tris.length]})()"); ok('Plane fitted to the mesh there',e[0]=='plane' and e[1][2]>.95 and e[2]>10,e); shot('fit')
    pg.keyboard.press('Escape'); pg.check('#mzKeep')
    ng=J("__mrt.S.geos.length"); pg.click('#mzMan [data-mzm=circle]')
    for k in range(3): click((60+20*C(0),0,10) if 0 else (20,-20,10) if k==0 else (-20,-20,10) if k==1 else (-20,20,10))
    e=J("(()=>{const e=__mrt.S.tmp[0].e;return [e.sub,e.r,e.c]})()"); ok('Circle through 3 points, kept as Geometry',e[0]=='arc' and near(e[1],20*math.sqrt(2)) and near(math.dist(e[2],(0,0,10)),0) and J("__mrt.S.geos.length")==ng+1,e)
    pg.uncheck('#mzKeep'); hide(); J("(()=>{const c=__mrt.cam();c.target=[90,15,5];})()"); pg.wait_for_timeout(150); pg.click('#mzMan [data-mzm=plane]')
    for q in((100,-15,W),(130,-15,0),(130,15,0)): click(q); shot('own-plane')
    m=last(); ok('Circle centre to a plane through 3 points',m['type']=='dist' and near(m['v'],abs((130-0)*S_(math.radians(30))-10*C(math.radians(30))),.01) and m.get('ax') and J("__mrt.mz.man")is None,m['v']); hide()
    J("(()=>{const c=__mrt.cam();c.target=[62,15,5];})()"); pg.wait_for_timeout(150)
    pg.click('[data-tool=angle]'); pg.click('#mzMan [data-mzm=line]')
    for q in((20,-20,10),(-20,20,10)): click(q)
    h=click((10,-20,10)); ok('Own line to an edge: 45 degrees',near(last()['v'],45,.01),last()['v'])
    # ---- the rest ----
    J("(()=>{const r=document.getElementById('mzTxtR');r.value=24;r.dispatchEvent(new Event('input'))})()"); pg.wait_for_timeout(150); ok('Text size slider',J("document.getElementById('mzTxt').value")=='24' and J("__mrt.S.labBoxes.at(-1).rh")==34)
    pg.click('#mzChips [data-mzt=plane]'); h=over(top); ok('Plane chip off: planes are not caught, the Filter bar follows',h['free'] and not J("document.querySelector('[data-flt=plane]').classList.contains('on')"),h); pg.click('#mzChips [data-mzt=plane]')
    pg.click('#pop_measure .popx'); ok('Closing the panel ends the tool',J("__mrt.S.tool")=='select' and not pg.is_visible('#mzOpt'))
    pg.click('#bEn'); pg.click('[data-tool=dist]'); pg.wait_for_timeout(150); t=pg.inner_text('#pop_measure'); ok('English',all(k in t for k in('Point','Edge','Make by hand','Snap range','Fitted plane')),t[:90]); shot('english')
    ok('Nothing wider than the panel',J("(()=>{const e=document.getElementById('pop_measure');return e.scrollWidth<=e.clientWidth+1})()"))
    ok('No errors',not errs,errs[:3]); b.close()
print('FAILED '+str(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
