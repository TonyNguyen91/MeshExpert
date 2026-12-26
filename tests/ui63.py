# Browser test (v1.26.0): Radius tool under the mouse (src/rad.js, src/core_curv.js).
# - moving over a cylinder / torus / freeform dome shows R min, R max and their directions at once, no click; the panel has the same
# - a click keeps the reading, Undo takes it away; a flat place takes 3 points; every number has a slider
# Run: python3 ui63.py [path to index.html] [folder for screenshots]
import sys,os,struct,math,tempfile
from playwright.sync_api import sync_playwright
PAGE=sys.argv[1] if len(sys.argv)>1 and sys.argv[1] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[2] if len(sys.argv)>2 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
TMP=tempfile.mkdtemp()
def grid(f,nu,nv): return [t for j in range(nv) for i in range(nu) for a,b,c,d in [(f(i/nu,j/nv),f((i+1)/nu,j/nv),f((i+1)/nu,(j+1)/nv),f(i/nu,(j+1)/nv))] for t in ((a,b,c),(a,c,d))]
def stl(name,T):
    with open(TMP+'/'+name,'wb') as f:
        f.write(b'\0'*80+struct.pack('<I',len(T)))
        for t in T: f.write(struct.pack('<12fH',0,0,0,*t[0],*t[1],*t[2],0))
C,S_=math.cos,math.sin; TT=2*math.pi
def tor(u,v): a,b=TT*(round(u*72)%72)/72,TT*(round(v*36)%36)/36; return ((20+5*C(b))*C(a),(20+5*C(b))*S_(a),5*S_(b))
stl('torus.stl',grid(tor,72,36))
def dome(u,v): x,y=60+(u-.5)*24,(v-.5)*24; return (x,y,20-(x-60)**2/80-y*y/180)      # at the top: R 40 along X, R 90 along Y
stl('dome.stl',grid(dome,48,48))
cyl=[]                                                                                 # a closed pin R 8, one strip long
for i in range(48):
    p,q=[(-50+8*C(TT*(k%48)/48),8*S_(TT*(k%48)/48)) for k in (i,i+1)]
    cyl+=[((*p,0),(*q,0),(*q,25)),((*p,0),(*q,25),(*p,25)),((-50,0,25),(*p,25),(*q,25)),((-50,0,0),(*q,0),(*p,0))]
stl('pin.stl',cyl)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_context(viewport={'width':1600,'height':900},offline=True).new_page(); J=pg.evaluate
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE)); ok('Version 1.26.0',J("document.getElementById('appVer').textContent")=='v1.26.0')
    pg.set_input_files('#file',[TMP+'/torus.stl',TMP+'/dome.stl',TMP+'/pin.stl']); pg.wait_for_function("__mrt.S.bodies.length==3"); pg.wait_for_timeout(500)
    def scr(q): return J("(q)=>{const c=__mrt.cam(),H=document.getElementById('gl').clientHeight,d=[0,1,2].map(k=>q[k]-c.target[k]),R=c.R,x=R[0]*d[0]+R[1]*d[1]+R[2]*d[2],y=R[3]*d[0]+R[4]*d[1]+R[5]*d[2],r=document.getElementById('gl').getBoundingClientRect();return [r.left+c.x+(x/(c.zoom*c.w/H)+1)/2*c.w,r.top+(1-y/c.zoom)/2*H]}",list(q))
    w=J("(()=>{const R=__mrt.cam().R;return [R[6],R[7],R[8]]})()"); az=math.atan2(w[1],w[0])
    pg.click('[data-tool=radius]'); ok('Every number has a slider',J("[...document.querySelectorAll('#radOpt input[type=number]')].length==3&&[...document.querySelectorAll('#radOpt input[type=number]')].every(n=>document.getElementById(n.id+'R').type=='range')") and pg.is_visible('#radOpt'))
    def over(q,name=''):
        x,y=scr(q); pg.mouse.move(x-3,y); pg.mouse.move(x,y); pg.wait_for_timeout(250)
        if SHOT and name: pg.screenshot(path=SHOT+'/'+name+'.png')
        return J("(()=>{const h=__mrt.S.radHov;return h&&h.cv?Object.assign({edge:h.edge&&h.edge.r},h.cv):null})()")
    n0=J("__mrt.S.measures.length")
    d=over((60.2,.2,20),'mat-tu-do'); t=pg.inner_text('#measPanel')
    ok('Dome: R min 40 along X, R max 90 along Y, bulging',d and abs(d['r1']-40)<.5 and abs(d['r2']-90)<1 and abs(d['d1'][0])>.99 and abs(d['d2'][1])>.99 and d['s1']==d['s2']==-1,d and [round(d['r1'],3),round(d['r2'],3)])
    ok('Panel shows both radii and both vectors',all(k in t for k in('R min','R max','Vector R min','Vector R max')))
    bt=.7; q=((20+5*C(bt))*C(az),(20+5*C(bt))*S_(az),5*S_(bt)); d=over(q,'mat-xuyen')
    ok('Torus outside: R min 5, R max follows the place',d and abs(d['r1']-5)<.02 and d['s1']==d['s2'] and d['r2']>25,d and [round(d['r1'],3),round(d['r2'],3)])
    bt=2.4; q=((20+5*C(bt))*C(az+math.pi),(20+5*C(bt))*S_(az+math.pi),5*S_(bt)); d=over(q,'yen-ngua'); r=(20+5*C(bt))/abs(C(bt))
    ok('Torus inside: saddle, one bulging and one hollow',d and abs(d['r1']-5)<.02 and d['s1']*d['s2']==-1 and abs(d['r2']/r-1)<.06,d and [round(d['r1'],3),round(d['r2'],3),'about',round(r,2)])
    ok('Nothing kept without a click',J("__mrt.S.measures.length")==n0)
    q=(-50+8*C(az),8*S_(az),12); d=over(q,'mat-tru')
    ok('Pin: R min 8, straight along Z',d and d['src']=='cyl' and abs(d['r1']-8)<.01 and d['r2']==0 and abs(d['d2'][2])>.999,d and round(d['r1'],4))
    pg.mouse.click(*scr(q)); pg.wait_for_timeout(200); m=J("__mrt.S.measures.at(-1)"); ok('Click keeps it',m['type']=='radius' and abs(m['r']-8)<.01 and m['cv']['r2']==0)
    pg.mouse.click(*scr((60.2,.2,20))); pg.wait_for_timeout(200); er=J("(()=>{const r=document.getElementById('gl').getBoundingClientRect();return [r.left+60,r.top+r.height-120]})()"); pg.mouse.move(*er); pg.wait_for_timeout(250)
    ok('Empty space: label gone, the kept ones stay',J("__mrt.S.radHov")is None and J("__mrt.S.measures.length")==n0+2 and 'R min' in pg.inner_text('#measList'))
    if SHOT: pg.screenshot(path=SHOT+'/da-ghim.png')
    x,y=scr((-50+8*C(az),8*S_(az),25)); pg.mouse.move(x,y); pg.wait_for_timeout(250); ok('Rim of the pin: round edge R 8 too',abs((J("__mrt.S.radHov.edge&&__mrt.S.radHov.edge.r")or 0)-8)<1e-2)
    J("(()=>{const e=document.getElementById('rdFlat');e.value=60;e.dispatchEvent(new Event('input',{bubbles:true}))})()"); d=over((60.2,.2,20)); ok('Flat from R 60: R 90 counts as straight',d and d['r2']==0 and abs(d['r1']-40)<.5); J("document.getElementById('rdFlatR').dispatchEvent(new Event('dblclick'))"); ok('Double-click: default back',pg.input_value('#rdFlat')=='5000')
    for a in (0,2,4): pg.mouse.click(*scr((-50+4*C(a),4*S_(a),25))); pg.wait_for_timeout(150)
    m=J("__mrt.S.measures.at(-1)"); ok('Flat top: 3 points give a circle',J("__mrt.S.measures.length")==n0+3 and 'cv' not in m and m['r']<8,round(m['r'],2))
    pg.click('#bUndo'); pg.click('#bUndo'); pg.wait_for_timeout(200); ok('Undo takes them away one by one',J("__mrt.S.measures.length")==n0+1)
    ok('No page errors',not errs,errs); b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
