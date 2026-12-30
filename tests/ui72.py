# Browser test (v1.33.0): solids opened from a STEP file can be saved as STEP again (src/brep.js, src/pat.js).
# - one part and an assembly: STEP written, opened again it has the same volume, box and number of faces
# - a moved body goes out where it stands; a mirrored copy goes out mirrored; a session file keeps the STEP data
# - a solid with a missing face is still opened, and the export says it is open
# - a B-rep body without STEP data is not called exportable, and the message says why
# Run: python3 ui72.py <fixtures folder> [path to index.html] [folder for a screenshot]
import sys,os,re,tempfile
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[3] if len(sys.argv)>3 else ''; fails=0
T=tempfile.mkdtemp()
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
INFO="""()=>__mrt.S.bodies.map(b=>{const P=b.geo.positions,I=b.geo.indices,m=b.matrix,Q=[];let v=0;const mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
for(let i=0;i<P.length;i+=3){const q=[0,1,2].map(k=>m[k]*P[i]+m[4+k]*P[i+1]+m[8+k]*P[i+2]+m[12+k]);Q.push(q);for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],q[k]);mx[k]=Math.max(mx[k],q[k])}}
for(let t=0;t<I.length;t+=3){const a=Q[I[t]],b=Q[I[t+1]],c=Q[I[t+2]];v+=(a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6}
return {n:b.name,v:v,box:mn.concat(mx),step:!!b.geo.step,brep:!!b.geo.brep,open:!!b.geo.stepOpen}})"""
near=lambda a,b,t: all(abs(x-y)<=t for x,y in zip(a,b))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_context(viewport={'width':1600,'height':900},offline=True,accept_downloads=True).new_page(); pg.set_default_timeout(40000); J=pg.evaluate
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.add_init_script("window.showDirectoryPicker=undefined"); pg.goto('file://'+os.path.abspath(PAGE)); pg.wait_for_timeout(300)
    ok('Version 1.33.0',pg.inner_text('#appVer')=='v1.33.0')
    idle=lambda: (pg.wait_for_timeout(150),pg.wait_for_function("document.getElementById('busy').style.display!='flex'"),pg.wait_for_timeout(150))
    def load(f):
        J("()=>{const S=__mrt.S;if(S.bodies.length)__mrt.delBodies(S.bodies.slice())}"); pg.set_input_files('#file',[f]); pg.wait_for_function("__mrt.S.bodies.length>0"); idle(); return J(INFO)
    def out(i=None):
        J("i=>{const S=__mrt.S;S.sel=new Set(i===null?S.bodies:[S.bodies[i]])}",i)
        with pg.expect_download() as d: J("bStep.click()")
        q=os.path.join(T,'o%d.step'%len(os.listdir(T))); d.value.save_as(q); idle(); return q,pg.inner_text('#status')
    faces=lambda f: len(re.findall(r'=\s*ADVANCED_FACE',open(f).read()))
    # ---- one part
    a=load(S+'/stp_part.step'); ok('Part opened with its STEP data',len(a)==1 and a[0]['step'] and a[0]['brep'] and not a[0]['open'],a)
    J("()=>{__mrt.S.sel=new Set(__mrt.S.bodies);__mrt.refresh&&__mrt.refresh()}")
    q,m=out(); ok('Part written',faces(q)==faces(S+'/stp_part.step'),(faces(q),faces(S+'/stp_part.step'),m))
    J("()=>{const m=__mrt.S.bodies[0].matrix;m[12]+=100;m[13]-=7}"); q2,_=out()
    # ---- mirrored copy (about the YZ plane of the scene)
    J("()=>{b_mirror.click()}"); pg.wait_for_timeout(300); print('planes',J("[...mirPl.options].map(o=>o.value+'='+o.text)"))
    J("()=>{mirMerge.checked=false;mirKeep.checked=true;mirOk.click()}"); pg.wait_for_function("__mrt.S.bodies.length==2"); idle()
    c=J(INFO); ok('Mirrored copy keeps STEP data',c[1]['step'] and abs(c[1]['v']-c[0]['v'])<1,c[1]); q3,_=out(1); q4,_=out()
    n=J("__mrt.sesRoundTrip()"); pg.wait_for_timeout(800); e=J(INFO); ok('Session file keeps both',len(e)==2 and all(x['step'] and x['brep'] for x in e)); q5,_=out(1)
    r=load(q); ok('Part opened again: same volume and box',abs(r[0]['v']-a[0]['v'])<1 and near(r[0]['box'],a[0]['box'],.02),(r[0]['v'],a[0]['v']))
    r=load(q2); ok('Moved part goes out where it stands',near(r[0]['box'],c[0]['box'],.02),r[0]['box'])
    r=load(q3); ok('Mirrored copy goes out mirrored',near(r[0]['box'],c[1]['box'],.02) and abs(r[0]['v']-a[0]['v'])<1 and not r[0]['open'] and not near(c[0]['box'],c[1]['box'],1),(r[0]['v'],r[0]['box']))
    r=load(q4); ok('Both in one file',len(r)==2)
    r=load(q5); ok('After the session file: same solid',near(r[0]['box'],c[1]['box'],.02))
    # ---- an assembly
    a=load(S+'/stp_asm.step'); ok('Assembly opened',len(a)==3 and all(x['step'] for x in a)); q,m=out(); ok('3 solids written','3' in m,m)
    J("()=>{const s=__mrt.S;s.sel=new Set(s.bodies)}")
    if SHOT: pg.screenshot(path=SHOT+'/stp_xuat_lai.png')
    r=load(q); ok('Same three solids',len(r)==3 and all(abs(x['v']-y['v'])<1 and near(x['box'],y['box'],.02) for x,y in zip(a,r)),[(x['v'],y['v']) for x,y in zip(a,r)])
    # ---- a face missing
    t=open(S+'/stp_part.step').read(); t=re.sub(r"(CLOSED_SHELL\s*\(\s*'[^']*'\s*,\s*\(\s*)#\d+\s*,",r'\1',t,count=1); h=os.path.join(T,'hole.step'); open(h,'w').write(t)
    r=load(h); print('hole',r[0]['step'],r[0]['open']); ok('Open solid is marked open',r[0]['open'])
    if r[0]['step']:
        q,m=out(); ok('Export says it is open','hở' in m,m)
    # ---- no STEP data (as opened by an older version)
    load(S+'/stp_part.step'); J("()=>{const s=__mrt.S;delete s.bodies[0].geo.step;s.sel=new Set(s.bodies);bStep.click()}"); pg.wait_for_timeout(400)
    ok('Without data: message says to open the file again','mở lại file STEP gốc' in pg.inner_text('#status'),pg.inner_text('#status'))
    pg.click('#bodyList .brow .nm'); pg.wait_for_timeout(200); ok('List does not call it exportable','không còn dữ liệu' in (pg.get_attribute('#bodyList .brow .nm','title') or ''),pg.get_attribute('#bodyList .brow .nm','title'))
    ok('No page errors',errs==[],errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
