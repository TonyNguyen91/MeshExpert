# Browser test (v1.11.0): Dynamesh on the left panel (between Decimate and Segment tool). Each body on its own: the mesh
# is rebuilt in place (Undo brings it back); Add / Sub / Intersect: one new closed body from the ticked bodies (moved ones
# too), the sources hidden. Resolution and cell size move together; every number has a slider.
# Run: python3 ui48.py <fixtures folder> [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c)
# volume and open edges of a body's mesh (world space)
INFO="""(i)=>{const b=__mrt.S.bodies[i],P=b.geo.positions,I=b.geo.indices,m=b.matrix;let v=0;const E=new Map();
 for(let t=0;t<I.length;t+=3){const q=[0,1,2].map(k=>{const j=3*I[t+k],x=P[j],y=P[j+1],z=P[j+2];return [m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]});
  const [a,c,d]=q;v+=a[0]*(c[1]*d[2]-c[2]*d[1])-a[1]*(c[0]*d[2]-c[2]*d[0])+a[2]*(c[0]*d[1]-c[1]*d[0]);
  for(let k=0;k<3;k++){const u=I[t+k],w=I[t+(k+1)%3],key=u*4294967296+w;E.set(key,(E.get(key)||0)+1);}}
 let open=0;for(const [key,c] of E){const u=Math.floor(key/4294967296),w=key%4294967296;if(c!==1||E.get(w*4294967296+u)!==1)open++;}
 return {vol:v/6,tris:I.length/3,open:open,vis:b.visible,name:b.name}}"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.18.0',pg.evaluate("document.getElementById('appVer').textContent")=='v1.18.0')
    ok('Dynamesh section right after Decimate',pg.evaluate("(()=>{const s=[...document.querySelectorAll('#leftScroll > .sec')]; const i=s.findIndex(x=>x.contains(document.getElementById('bApply'))); return s[i+1]&&s[i+1].id=='dynSec'})()"))
    pg.click('#rtabs [data-tab=mesh]')   # Decimate / Dynamesh / Segment / Mesh -> STEP live on the Mesh tab (v1.18.0)
    ok('Sliders with number boxes',pg.evaluate("['dynRes','dynH','dynSm'].every(k=>document.getElementById(k+'R').type=='range'&&document.getElementById(k).type=='number')"))
    pg.set_input_files('#file',[S+'/m_plate.stl',S+'/m_peg.stl']); pg.wait_for_function("__mrt.S.bodies.length==2"); pg.wait_for_timeout(300)
    # move the peg into the plate (a body transform: Dynamesh works in world space)
    pg.evaluate("(()=>{const m=__mrt.S.bodies[1].matrix;m[12]=-60;m[13]=-15;})()")
    vp=pg.evaluate(INFO,0)['vol']; vg=pg.evaluate(INFO,1)['vol']
    # resolution <-> cell size, for the ticked bodies
    pg.evaluate("__mrt.S.sel.add(__mrt.S.bodies[0])")
    pg.fill('#dynRes','200'); pg.dispatch_event('#dynRes','input')
    ok('Resolution 200 on a 40 mm plate: cell 0.2 mm',abs(float(pg.input_value('#dynH'))-0.2)<1e-6,pg.input_value('#dynH'))
    pg.fill('#dynH','0.4'); pg.dispatch_event('#dynH','input')
    ok('Cell 0.4 mm: resolution 100',pg.input_value('#dynRes')=='100' and pg.input_value('#dynResR')=='100',pg.input_value('#dynRes'))
    # each body on its own
    pg.click('#dynRun'); pg.wait_for_function("document.getElementById('dynRes2').textContent.length>0",timeout=60000)
    a=pg.evaluate(INFO,0)
    ok('Each: plate rebuilt closed, same body',a['open']==0 and a['tris']>10000 and pg.evaluate("__mrt.S.bodies.length")==2,a)
    ok('Each: sharp edges keep the volume (±1%)',abs(a['vol']/vp-1)<0.01,(a['vol'],vp))
    pg.click('#bUndo'); pg.wait_for_timeout(200)
    ok('Undo: original mesh back',pg.evaluate(INFO,0)['tris']==208)
    # Add: one new body, sources hidden
    pg.evaluate("(()=>{__mrt.S.sel.clear();__mrt.S.bodies.forEach(b=>__mrt.S.sel.add(b))})()")
    pg.select_option('#dynOp','union'); pg.fill('#dynRes','150'); pg.dispatch_event('#dynRes','input')
    pg.evaluate("document.getElementById('dynRes2').textContent=''")
    pg.click('#dynRun'); pg.wait_for_function("document.getElementById('dynRes2').textContent.length>0",timeout=60000)
    n=pg.evaluate("__mrt.S.bodies.length"); u=pg.evaluate(INFO,n-1)
    ok('Add: a new closed body',n==3 and u['open']==0 and u['name'].endswith('_Dynamesh'),u)
    ok('Add: sources hidden',not pg.evaluate(INFO,0)['vis'] and not pg.evaluate(INFO,1)['vis'])
    ok('Add: volume = plate + peg - overlap',u['vol']<vp+vg and u['vol']>max(vp,vg),(u['vol'],vp,vg))
    pg.wait_for_timeout(300); pg.screenshot(path='/tmp/dyn_add.png')
    # Sub: plate minus peg
    pg.click('#bUndo'); pg.wait_for_timeout(200)
    pg.evaluate("(()=>{__mrt.S.sel.clear();__mrt.S.bodies.forEach(b=>__mrt.S.sel.add(b))})()")
    pg.select_option('#dynOp','sub'); pg.evaluate("document.getElementById('dynRes2').textContent=''")
    pg.click('#dynRun'); pg.wait_for_function("document.getElementById('dynRes2').textContent.length>0",timeout=60000)
    s=pg.evaluate(INFO,pg.evaluate("__mrt.S.bodies.length")-1)
    ok('Sub: closed, plate minus the peg',s['open']==0 and s['vol']<vp*0.99 and s['vol']>vp*0.5,(s['vol'],vp))
    pg.click('#bUndo'); pg.wait_for_timeout(200)
    pg.evaluate("(()=>{__mrt.S.sel.clear();__mrt.S.bodies.forEach(b=>__mrt.S.sel.add(b))})()")
    pg.select_option('#dynOp','and'); pg.evaluate("document.getElementById('dynRes2').textContent=''")
    pg.click('#dynRun'); pg.wait_for_function("document.getElementById('dynRes2').textContent.length>0",timeout=60000)
    i=pg.evaluate(INFO,pg.evaluate("__mrt.S.bodies.length")-1)
    ok('Intersect: plate + peg - union = overlap',i['open']==0 and abs(i['vol']-(vp+vg-u['vol']))<0.03*(vp+vg-u['vol']),(i['vol'],vp+vg-u['vol']))
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS %d'%fails if fails else 'ALL OK')
