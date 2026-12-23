# Browser test (v1.23.0): Smooth / Polish on the Mesh Tools tab (src/smooth.js, src/core_smooth.js).
# - whole body: grain goes down, box / volume stay, triangles stay the same, Undo brings the old mesh back; every number has a slider
# - largest shift in mm also on a scaled body; Polish; several bodies = one Undo step
# - brush: only the place under it changes, the view does not turn, picture = the same mesh drawn fresh, one stroke = one Undo step
# Run: python3 ui62.py [path to index.html] [folder for screenshots]
import sys,os,struct,math,random,tempfile
from playwright.sync_api import sync_playwright
PAGE=sys.argv[1] if len(sys.argv)>1 and sys.argv[1] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[2] if len(sys.argv)>2 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
random.seed(3); TMP=tempfile.mkdtemp()
def ball(path,r=20,nu=160,nv=80,noise=0.15):       # a grainy ball as an STL
    V={}
    def v(j,i):
        i%=nu; k=(j,i if 0<j<nv else 0)
        if k not in V:
            q=r+random.uniform(-noise,noise); a=math.pi*j/nv; b=2*math.pi*i/nu; V[k]=(q*math.sin(a)*math.cos(b),q*math.sin(a)*math.sin(b),q*math.cos(a))
        return V[k]
    T=[]
    for j in range(nv):
        for i in range(nu):
            a,b,c,d=v(j,i),v(j+1,i),v(j+1,i+1),v(j,i+1)
            if j<nv-1: T.append((a,b,c))
            if j: T.append((a,c,d))
    with open(path,'wb') as f:
        f.write(b'\0'*80+struct.pack('<I',len(T)))
        for t in T: f.write(struct.pack('<12fH',0,0,0,*t[0],*t[1],*t[2],0))
ball(TMP+'/ball.stl')
# grain (rms of |p|-20 away from the poles), triangles, volume
INFO="""(i)=>{const b=__mrt.S.bodies[i||0],P=b.geo.positions,I=b.geo.indices;let s=0,n=0,v=0;for(let k=0;k<P.length;k+=3)if(Math.abs(P[k+2])<16){const d=Math.hypot(P[k],P[k+1],P[k+2])-20;s+=d*d;n++}
 for(let t=0;t<I.length;t+=3){const a=3*I[t],c=3*I[t+1],d=3*I[t+2];v+=P[a]*(P[c+1]*P[d+2]-P[c+2]*P[d+1])-P[a+1]*(P[c]*P[d+2]-P[c+2]*P[d])+P[a+2]*(P[c]*P[d+1]-P[c+1]*P[d])}
 return {rms:Math.sqrt(s/n),tris:I.length/3,vol:v/6}}"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True); pg=ctx.new_page(); J=pg.evaluate
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type in('error','warning') and 'GL' in m.text and 'ReadPixels' not in m.text else None)
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.24.1',J("document.getElementById('appVer').textContent")=='v1.24.1')
    pg.click('#rtabs [data-tab=mesh]'); pg.click('#ribbon .mtb[data-pop=smo]')
    ok('Dialog opens',pg.is_visible('#smoSec'))
    ok('Every number has a slider',J("[...document.querySelectorAll('#smoSec input[type=number]')].every(n=>document.getElementById(n.id+'R').type=='range')"))
    pg.set_input_files('#file',TMP+'/ball.stl'); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(400); pg.click('#bSelAll')
    def setv(k,v): pg.fill('#'+k,str(v)); pg.dispatch_event('#'+k,'input')
    def run():
        J("document.getElementById('smRes').textContent=''"); pg.click('#smRun'); pg.wait_for_function("document.getElementById('smRes').textContent.length>0",timeout=60000); pg.wait_for_timeout(200); return pg.inner_text('#smRes')
    o=J(INFO)
    if SHOT: pg.screenshot(path=SHOT+'/0-before.png')
    t=run(); a=J(INFO)
    ok('Smooth: grain under half',a['rms']<0.5*o['rms'],(round(o['rms'],4),round(a['rms'],4)))
    ok('Smooth: same triangles, volume within 0.3%',a['tris']==o['tris'] and abs(a['vol']/o['vol']-1)<0.003,t.replace('\n',' | '))
    if SHOT: pg.screenshot(path=SHOT+'/1-smooth.png')
    pg.click('#bUndo'); pg.wait_for_timeout(200); ok('Undo: old mesh back',J(INFO)==o)
    pg.select_option('#smMode','polish'); run(); q=J(INFO)
    ok('Polish: grain under half, volume within 1%',q['rms']<0.5*o['rms'] and abs(q['vol']/o['vol']-1)<0.01,round(q['rms'],4))
    if SHOT: pg.screenshot(path=SHOT+'/2-polish.png')
    pg.click('#bUndo'); pg.wait_for_timeout(200); pg.select_option('#smMode','smooth')
    # limit in mm on a body scaled x2 (world mm)
    J("(()=>{const m=__mrt.S.bodies[0].matrix;m[0]=m[5]=m[10]=2})()"); J("window.__o=__mrt.S.bodies[0].geo.positions")
    setv('smDev',0.1); setv('smIt',40); run()
    d=J("(()=>{const P=__mrt.S.bodies[0].geo.positions;let m=0;for(let i=0;i<P.length;i+=3)m=Math.max(m,2*Math.hypot(P[i]-__o[i],P[i+1]-__o[i+1],P[i+2]-__o[i+2]));return m})()")
    ok('Largest shift 0.1 mm held on a scaled body',0.09<d<=0.1+1e-4,round(d,5)); pg.click('#bUndo'); pg.wait_for_timeout(200); setv('smDev',0); setv('smIt',10)
    J("(()=>{const m=__mrt.S.bodies[0].matrix;m[0]=m[5]=m[10]=1})()")
    # two bodies: one Undo step
    pg.set_input_files('#file',TMP+'/ball.stl'); pg.wait_for_function("__mrt.S.bodies.length==2"); pg.wait_for_timeout(300); pg.click('#bSelAll'); run()
    ok('Two ticked bodies: both smoothed',all(J(INFO,i)['rms']<0.5*o['rms'] for i in (0,1)))
    pg.click('#bUndo'); pg.wait_for_timeout(200); ok('... and one Undo for both',all(abs(J(INFO,i)['rms']-o['rms'])<1e-9 for i in (0,1)))
    pg.click('#bUndo'); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(200)
    # brush
    pg.click('#smBrush'); ok('Brush on',J("document.getElementById('smBrush').classList.contains('on')"))
    bb=pg.locator('#gl').bounding_box(); cx,cy=bb['x']+bb['width']/2,bb['y']+bb['height']/2
    J("window.__o=__mrt.S.bodies[0].geo.positions"); setv('smStr',100)
    pg.mouse.move(cx-90,cy); pg.mouse.down()
    for k in range(4): pg.mouse.move(cx+90,cy+4*k,steps=8); pg.mouse.move(cx-90,cy+4*k,steps=8)
    pg.wait_for_timeout(200); live=pg.screenshot(clip={'x':cx-200,'y':cy-150,'width':400,'height':300}); pg.mouse.up(); pg.wait_for_timeout(300)
    r=J("(()=>{const P=__mrt.S.bodies[0].geo.positions;let n=0,m=0;for(let i=0;i<P.length;i+=3){const d=Math.hypot(P[i]-__o[i],P[i+1]-__o[i+1],P[i+2]-__o[i+2]);if(d>0){n++;m=Math.max(m,d)}}return {n:n,all:P.length/3,m:m}})()")
    ok('Brush: only part of the ball changed',0<r['n']<0.35*r['all'] and r['m']>0.05,r)
    ok('Brush: result shown',len(pg.inner_text('#smRes'))>0,pg.inner_text('#smRes'))
    if SHOT: pg.screenshot(path=SHOT+'/3-brush.png')
    # the picture updated in place = the same mesh drawn from scratch
    from PIL import Image,ImageChops; import io
    clip={'x':cx-200,'y':cy-150,'width':400,'height':300}; pg.mouse.move(cx,bb['y']+bb['height']-60); pg.wait_for_timeout(300)
    s1=Image.open(io.BytesIO(pg.screenshot(clip=clip))).convert('RGB')
    J("(()=>{const g=__mrt.S.bodies[0].geo;g.gl=null;g.zs=null;})()"); pg.mouse.move(cx+5,bb['y']+bb['height']-62); pg.wait_for_timeout(500)
    s2=Image.open(io.BytesIO(pg.screenshot(clip=clip))).convert('RGB'); h=ImageChops.difference(s1,s2).convert('L').histogram(); bad=sum(h[12:])
    ok('Picture updated in place = drawn from scratch',bad<60,bad)
    ok('Pointer still finds the surface (refitted tree)',J("(()=>{const g=__mrt.S.bodies[0].geo;return !!g.bvh&&g.bvh.P===g.positions})()"))
    pg.click('#bUndo'); pg.wait_for_timeout(200); ok('One stroke = one Undo step',J("(()=>{const P=__mrt.S.bodies[0].geo.positions;return P===__o||P.every((v,i)=>v===__o[i])})()"))
    pg.click('#bRedo'); pg.wait_for_timeout(200); ok('Redo',J("__mrt.S.bodies[0].geo.positions.some((v,i)=>v!==__o[i])"))
    pg.select_option('#smMode','polish'); pg.mouse.move(cx,cy); pg.mouse.down(); pg.mouse.move(cx+60,cy+60,steps=6); pg.mouse.up(); pg.wait_for_timeout(200)
    ok('Polish brush works','NaN' not in pg.inner_text('#smRes') and J("__mrt.S.bodies[0].geo.positions.every(isFinite)"),pg.inner_text('#smRes'))
    pg.keyboard.press('Escape'); ok('Esc puts the brush away',not J("document.getElementById('smBrush').classList.contains('on')"))
    pg.click('#bEn'); ok('English',pg.inner_text('#smRun')=='Whole body'); pg.click('#bVi')
    ok('No page / WebGL errors',not errs,errs[:3])
    b.close()
print('FAILS %d'%fails if fails else 'ALL OK'); sys.exit(1 if fails else 0)
