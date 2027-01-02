# Browser test (v1.33.0): Extrude to plane (Mesh Tools > Modify): mesh and B-rep bodies, 0 and 5 degrees, preview, pick, lock.
# Run: python3 ui75.py <fixtures folder> [path to index.html] [folder for pictures]
import sys,os,math
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SH=sys.argv[3] if len(sys.argv)>3 else None; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else ''));  fails+= (not c); sys.stdout.flush()
R=32.8224583315638; V0=412506.0945204059; V5=513695.2548407044     # Onshape's results for this ball and a plane 100 mm from its centre
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1920,'height':1000},offline=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('dialog',lambda d: d.accept())
    J=lambda e: pg.evaluate(e)
    def shot(n):
        if SH: pg.screenshot(path=os.path.join(SH,n))
    def idle(ms=300): pg.wait_for_timeout(150); pg.wait_for_function("getComputedStyle(document.getElementById('busy')).display=='none'",timeout=120000); pg.wait_for_timeout(ms)
    row=lambda i: pg.locator('#bodyList .brow:not(.hd)').nth(i)
    click=lambda i: J("document.getElementById('%s').click()"%i)
    def put(i,v): J("(()=>{const e=document.getElementById('%s');e.value='%s';e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input'))})()"%(i,v))
    INFO="""(i)=>{const b=__mrt.S.bodies[i],P=b.geo.positions,I=b.geo.indices,m=b.matrix;let v=0,lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];const W=[];for(let k=0;k<P.length;k+=3){const x=P[k],y=P[k+1],z=P[k+2],q=[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];W.push(q);q.forEach((c,a)=>{lo[a]=Math.min(lo[a],c);hi[a]=Math.max(hi[a],c)})}
      const E=new Map();for(let t=0;t<I.length;t+=3){const[a,c,d]=[W[I[t]],W[I[t+1]],W[I[t+2]]];v+=(a[0]*(c[1]*d[2]-c[2]*d[1])-a[1]*(c[0]*d[2]-c[2]*d[0])+a[2]*(c[0]*d[1]-c[1]*d[0]))/6;for(let k=0;k<3;k++){const u=I[t+k],w=I[t+(k+1)%3];E.set(u+'_'+w,(E.get(u+'_'+w)||0)+1)}}
      let open=0;for(const[k,c]of E){const[u,w]=k.split('_');if(c!==1||E.get(w+'_'+u)!==1)open++}
      return {v,lo,hi,open,brep:!!b.geo.brep,step:(b.geo.step||'').length,faces:((b.geo.step||'').match(/ADVANCED_FACE/g)||[]).length,cone:/CONICAL_SURFACE/.test(b.geo.step||''),cyl:/CYLINDRICAL_SURFACE/.test(b.geo.step||''),vis:b.visible,n:__mrt.S.bodies.length}}"""
    info=lambda i=0: pg.evaluate(INFO,i)
    near=lambda a,b,r: abs(a-b)<=r*abs(b)
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.36.0',J("document.getElementById('appVer').textContent")=='v1.36.0')
    # ---- B-rep ball, as in Onshape
    pg.set_input_files('#file',[S+'/ball.step']); pg.wait_for_function("__mrt.S.bodies.length==1",timeout=90000); idle()
    pg.click('#rtabs [data-tab=mesh]'); pg.click('#ribbon .mtb[data-pop=ext]'); J("document.getElementById('bSelAll')&&document.getElementById('bSelAll').click()"); pg.wait_for_timeout(500)
    ok('Dialog is open',pg.is_visible('#exRun')); ok('First plane touches the body from below',abs(float(J("document.getElementById('exPos').value"))+R)<0.1,J("document.getElementById('exPos').value"))
    put('exPos',-100); put('exAng',5); pg.wait_for_function("__mrt.S.ghosts.length==1",timeout=30000); idle(); J("document.getElementById('bFit').click()"); pg.wait_for_timeout(300)
    ok('Distance to the centre is shown','100' in J("document.getElementById('exRes').textContent"),J("document.getElementById('exRes').textContent")); shot('xem-truoc.png')
    pg.click('#exRun'); idle(600); q=info()
    ok('B-rep ball 5 deg: volume as Onshape',near(q['v'],V5,2e-3) and q['open']==0,q); ok('It is a B-rep with 3 faces: ball, cone, plane',q['brep'] and q['faces']==3 and q['cone'])
    ok('Plane at -100, radius 41.697',abs(q['lo'][2]+100)<1e-3 and abs(q['hi'][0]-41.6967)<0.02); ok('Preview is gone',J("__mrt.S.ghosts.length")==0)
    ok('No error',J("!document.getElementById('errBox').classList.contains('on')"),J("document.getElementById('msg').textContent")); shot('brep-5-do.png')
    click('bUndo'); idle(); ok('Undo',near(info()['v'],4/3*math.pi*R**3,5e-3))
    put('exAng',0); pg.click('#exRun'); idle(600); q=info(); ok('B-rep ball 0 deg',near(q['v'],V0,2e-3) and q['brep'] and q['faces']==3 and q['cyl'] and q['open']==0,q); click('bUndo'); idle()
    # ---- the same as a mesh
    J("()=>{const b=__mrt.S.bodies[0];b.geo.brep=false;b.geo.brepE=null;b.geo.step=''}"); put('exAng',5); pg.click('#exRun'); idle(600); q=info(); ok('Mesh ball 5 deg',near(q['v'],V5,3e-3) and not q['brep'] and q['open']==0,q); shot('mesh-5-do.png')
    click('bUndo'); idle(); put('exAng',0); pg.click('#exRun'); idle(600); q=info(); ok('Mesh ball 0 deg',near(q['v'],V0,3e-3) and q['open']==0,q); click('bOrig'); idle(); ok('Back to original',near(info()['v'],4/3*math.pi*R**3,5e-3))
    # ---- lock: nothing changes
    row(0).locator('.lckI').click(); v=info()['v']; pg.click('#exRun'); idle(); ok('Locked: left as it is',info()['v']==v); row(0).locator('.lckI').click()
    # ---- other side of a plane through the body, keep original
    J("document.getElementById('exKeep').click()"); put('exPl','yz'); put('exPos',10); pg.wait_for_timeout(400); ok('Other side can be chosen',not J("document.getElementById('exFlip').disabled")); pg.click('#exRun'); idle(); q=info(1)
    ok('YZ at 10: the big side is kept',q['n']==2 and abs(q['hi'][0]-10)<1e-3 and abs(q['lo'][0]+R)<0.05 and not info(0)['vis'],q); click('bUndo'); idle(); J("document.getElementById('exFlip').click()"); pg.click('#exRun'); idle(); q=info(1)
    ok('Other side',abs(q['lo'][0]-10)<1e-3 and abs(q['hi'][0]-R)<0.05,q); click('bUndo'); idle(); J("document.getElementById('exFlip').click();document.getElementById('exKeep').click()")
    # ---- a part with a boss and a hole: B-rep
    J("document.getElementById('bSelNone').click()"); pg.set_input_files('#file',[S+'/ext_part.step']); pg.wait_for_function("__mrt.S.bodies.length==2",timeout=90000); idle()
    J("()=>{const s=__mrt.S;s.bodies[0].visible=false}"); J("document.getElementById('bSelNone').click()"); row(1).locator('input').nth(0).click(); J("document.getElementById('bFit').click()")
    put('exPl','xy'); put('exPos',-30); v=(60*40-math.pi*36)*38+math.pi*64*17
    for a in (0,3):
        put('exAng',a); pg.wait_for_timeout(200); pg.click('#exRun'); idle(600); q=info(1); ok('Part %d deg: B-rep, closed'%a,q['brep'] and q['open']==0 and (a or near(q['v'],v,2e-3)) and abs(q['lo'][2]+30)<1e-3 and abs(q['lo'][0]+38*math.tan(math.radians(a)))<0.01,dict(q,ref=v)); shot('chi-tiet-%d-do.png'%a); click('bUndo'); idle()
    # ---- a moved and turned body: the plane stays where it is
    J("()=>{const b=__mrt.S.bodies[1],c=Math.cos(0.5),s=Math.sin(0.5);b.matrix=[c,0,-s,0,0,1,0,0,s,0,c,0,5,6,40,1]}"); put('exAng',2); pg.wait_for_timeout(300); pg.click('#exRun'); idle(600); q=info(1); ok('Turned body',q['open']==0 and abs(q['lo'][2]+30)<2e-3,q); click('bUndo'); idle()
    # ---- pick a face
    pg.click('#exPick'); ok('Pick tool',J("__mrt.S.tool")=='extpick'); J("[...document.querySelectorAll('#views button,[data-view]')].length"); 
    r=J("(()=>{const b=__mrt.S.bodies[1],m=b.matrix,c=document.getElementById('gl').getBoundingClientRect(),q=[52,34,8],w=[0,1,2].map(k=>m[k]*q[0]+m[4+k]*q[1]+m[8+k]*q[2]+m[12+k]),p=__mrt.project(w);return [c.left+p[0],c.top+p[1]]})()")
    pg.mouse.move(*r); pg.wait_for_timeout(300); pg.mouse.click(*r); pg.wait_for_timeout(300); ok('A face is picked',J("document.getElementById('exPl').value")=='pick' and J("__mrt.S.tool")=='select',J("document.getElementById('status').textContent"))
    put('exPos',20); put('exAng',0); pg.wait_for_timeout(600); shot('chon-mat.png'); pg.click('#exRun'); idle(600); q=info(1); ok('Extruded up to 20 above the face',q['open']==0 and q['v']>1.5*v/3,q)
    pg.click('#pop_ext .pophd .popx'); pg.wait_for_timeout(400); ok('Closed: no preview',J("__mrt.S.ghosts.length")==0)
    ok('No page errors',not errs,errs)
    b.close()
print('ALL OK' if not fails else 'FAILS %d'%fails)
sys.exit(1 if fails else 0)
