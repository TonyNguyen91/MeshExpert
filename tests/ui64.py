# Browser test (v1.26.0): Section "Snap" and the sketch plane picker on a big Dynamesh body.
# - a flat face of hundreds of thousands of triangles lights up at once (drawn by the graphics card, not as a 2D path)
# - the faces of a big body are recognised in a worker, never on the page while the mouse moves; a click before that still cuts
# Run: python3 ui64.py <fixtures folder> [path to index.html] [folder for screenshots]
import sys,os,time
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[3] if len(sys.argv)>3 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_context(viewport={'width':1600,'height':900},offline=True).new_page(); J=pg.evaluate; pg.set_default_timeout(60000)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE)); ok('Version 1.26.0',J("document.getElementById('appVer').textContent")=='v1.26.0')
    pg.set_input_files('#file',[S+'/m_plate.stl']); pg.wait_for_function("__mrt.S.bodies.length==1")
    J("__mrt.S.sel.add(__mrt.S.bodies[0])")
    pg.click('#rtabs [data-tab=mesh]'); pg.click('#ribbon .mtb[data-pop=dyn]'); pg.fill('#dynRes','500'); pg.dispatch_event('#dynRes','input'); pg.click('#dynRun')
    pg.wait_for_function("document.getElementById('dynRes2').textContent.length>0"); n=J("__mrt.S.bodies[0].geo.indices.length/3"); ok('Dynamesh: over a million triangles',n>1e6,n)
    pg.click('#rtabs [data-tab=home]')
    # a moved and turned body; faces recognised on the page are counted
    J("(()=>{const c=__mrt.core,f=c.features;window.nf=0;c.features=function(){nf++;return f.apply(this,arguments)};const m=__mrt.S.bodies[0].matrix,a=.3;m[0]=m[5]=Math.cos(a);m[1]=Math.sin(a);m[4]=-m[1];m[12]=7;m[14]=3;__mrt.S.bodies[0].feat=null})()")
    def at(q): return J("(q)=>{const m=__mrt.S.bodies[0].matrix,w=[0,1,2].map(k=>m[k]*q[0]+m[4+k]*q[1]+m[8+k]*q[2]+m[12+k]),s=__mrt.project(w),r=document.getElementById('gl').getBoundingClientRect();return [r.left+s[0],r.top+s[1]]}",q)
    g=J("[__mrt.S.bodies[0].geo.min,__mrt.S.bodies[0].geo.max]"); lo,hi=g
    P=lambda u,v:[lo[0]+u*(hi[0]-lo[0]),lo[1]+v*(hi[1]-lo[1]),hi[2]]
    HOV="(()=>{const e=__mrt.S.skHov;return e&&{n:e.n,k:e.tris?e.tris.length:-1,bad:!!e.bad,wait:!!e.wait}})()"
    def move(q):
        x,y=at(q); t=time.time(); pg.mouse.move(x,y); J("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))"); return time.time()-t
    J("(()=>{const e=document.getElementById('secAx');e.value='pick';e.dispatchEvent(new Event('change'))})()")
    t=move(P(.2,.2)); h=J(HOV); ok('First hover: a face normal at once, nothing recognised on the page',h and abs(h['n'][2]-1)<1e-3 and J("nf")==0,(h,round(t,2)))
    pg.wait_for_function("__mrt.S.skHov&&__mrt.S.skHov.tris.length>0"); h=J(HOV); ok('Recognised in the background: the face lights up without moving the mouse',h['k']>1e5 and J("nf")==0,h)
    ts=[move(P(.2+.05*i,.2)) for i in range(5)]; ok('Moving over the lit face stays quick',max(ts)<4,[round(x,2) for x in ts])
    if SHOT: pg.screenshot(path=SHOT+'/snap-mat-dynamesh.png')
    pg.mouse.click(*at(P(.3,.2))); pg.wait_for_timeout(300); s=J("(()=>{const s=__mrt.S.sec;return {on:s.on,n:s.n,d:s.d,t:__mrt.S.tool,h:__mrt.S.skHov}})()")
    ok('Click: section on that face',s['on'] and abs(s['n'][2]-1)<1e-6 and abs(s['d']-hi[2]-3)<.01 and s['t']=='select' and s['h'] is None,s)
    J("(()=>{const e=document.getElementById('secPos');e.value=500;e.dispatchEvent(new Event('input'))})()"); pg.wait_for_timeout(300)
    if SHOT: pg.screenshot(path=SHOT+'/mat-cat.png')
    J("(()=>{const e=document.getElementById('secOn');e.checked=false;e.dispatchEvent(new Event('change'))})()")
    # clicked before the faces are known: the triangle under the mouse gives the plane
    J("__mrt.S.bodies[0].feat=null"); pg.evaluate("document.getElementById('bSecPick').click()"); pg.mouse.click(*at(P(.25,.25))); pg.wait_for_timeout(200)
    ok('Click before that: cuts too',J("__mrt.S.sec.on&&Math.abs(__mrt.S.sec.n[2]-1)<1e-3&&nf===0"))
    J("(()=>{const e=document.getElementById('secOn');e.checked=false;e.dispatchEvent(new Event('change'))})()")
    pg.wait_for_function("!!__mrt.S.bodies[0].feat"); x,y=at(P(.25,.25)); r=J("(q)=>{const r=document.getElementById('gl').getBoundingClientRect(),e=__mrt.skPlaneEnt(q[0]-r.left,q[1]-r.top);return e&&[e.tris.length,e.n]}",[x,y])
    ok('Sketch plane: the same flat face',r and r[0]>1e5 and abs(r[1][2]-1)<1e-6 and J("nf")==0,r)
    ok('No page errors',not errs,errs); b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
