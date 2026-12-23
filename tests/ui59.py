# Browser test (v1.24.1): STP -> STL on the Mesh Tools tab (src/s2m.js).
# - one part and an assembly: right volume, closed meshes, finer tolerance = more triangles
# - progress only goes up, time run and time left are shown, the app stays usable, Stop works
# - save one STL, one STL per solid into a folder (never over a file there), without the file pickers: download / zip
# - open in the app as one body or one per solid (colours from the file), Undo; a broken file gives a message
# Run: python3 ui59.py <fixtures folder> [path to index.html] [folder for a screenshot]
import sys,os,struct,io,zipfile
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[3] if len(sys.argv)>3 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
def stl(d):   # volume, triangles, every edge used once each way
    d=bytes(d); n=struct.unpack_from('<I',d,80)[0]; assert len(d)==84+50*n; vol=0; E={}
    for i in range(n):
        v=struct.unpack_from('<9f',d,84+50*i+12); a,b,c=v[:3],v[3:6],v[6:]
        vol+=(a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6
        for p,q in ((a,b),(b,c),(c,a)): E[(p,q)]=E.get((p,q),0)+1
    return vol,n,all(k==1 and E.get((q,p))==1 for (p,q),k in E.items())
FAKE="""
window.__fs={files:{},dir:{'cube.stl':1},seen:[]};
const W=(o,n)=>({name:n,createWritable:async()=>{const p=[];return {write:async b=>p.push(b),close:async()=>{o[n]=Array.from(new Uint8Array(await new Blob(p).arrayBuffer()));}}}});
window.showSaveFilePicker=async o=>{__fs.sug=o.suggestedName;return W(__fs.files,o.suggestedName);};
window.showDirectoryPicker=async()=>({name:'out',keys:async function*(){yield* Object.keys(__fs.dir);},getFileHandle:async n=>W(__fs.dir,n)});
"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True,accept_downloads=True); ctx.add_init_script(FAKE); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); J=pg.evaluate
    pg.goto('file://'+os.path.abspath(PAGE)); pg.wait_for_timeout(300)
    ok('Version 1.24.1',pg.inner_text('#appVer')=='v1.24.1')
    pg.click('#rtabs [data-tab=mesh]'); pg.click('#ribbon .mtb[data-pop=s2m]')
    ok('Dialog open; nothing to run, save or open yet',pg.is_visible('#s2mSec') and all(pg.is_disabled('#'+k) for k in ('s2Run','s2Save','s2Open')))
    ok('Tolerance slider with a number box',J("s2TolR.type=='range'&&s2Tol.type=='number'"))
    J("""()=>{window.__log=[];new MutationObserver(()=>{if(s2EtaRow.style.display!='none')__log.push([parseInt(s2Pct.textContent),s2El.textContent,s2Eta.textContent,s2Stage.textContent])}).observe(s2Pct,{childList:true,characterData:true,subtree:true})}""")
    def conv(f,tol):
        pg.set_input_files('#s2File',[os.path.join(S,x) for x in f]); pg.fill('#s2Tol',str(tol)); J("__log.length=0"); pg.click('#s2Run')
        ok('Running: Stop shown, 3D view not blocked',pg.is_visible('#s2Stop') and J("busy.style.display!='flex'") and pg.is_visible('#s2EtaRow'))
        pg.wait_for_function("s2Stop.style.display=='none'",timeout=120000); L=J("__log"); P=[q[0] for q in L]
        ok('Progress only goes up, with time left',len(P)>1 and P==sorted(P) and P[-1]<100 and all(q[2].startswith('≈') for q in L),L[len(L)//2])
    save=lambda: (pg.click('#s2Save'),pg.wait_for_timeout(500))
    # ---- one part
    conv(['stp_part.step'],0.1); n0=J("s2Res.textContent"); save(); v1=stl(J("__fs.files['stp_part.stl']"))
    conv(['stp_part.step'],0.005); save(); v2=stl(J("__fs.files['stp_part.stl']"))
    ok('One STL, named after the STP',J("__fs.sug")=='stp_part.stl')
    ok('Volume of the part (24226.5 mm3)',abs(v2[0]-24226.508)<3 and abs(v1[0]-24226.508)<40,(v1,v2))
    ok('Finer tolerance = more triangles; closed meshes',v2[1]>2*v1[1] and v1[2] and v2[2],(v1[1],v2[1]))
    if SHOT: pg.screenshot(path=SHOT+'/s2m_done.png')
    # ---- an assembly
    conv(['stp_asm.step'],0.02); save(); v=stl(J("__fs.files['stp_asm.stl']")); ok('Assembly as one STL (14545 mm3)',abs(v[0]-14544.98)<25 and v[2],v)
    pg.select_option('#s2Mode','each'); save(); d=J("__fs.dir")
    ok('One STL per solid; the file there is kept',sorted(d)==['ball.stl','cube.stl','cube_2.stl','rod.stl'] and d['cube.stl']==1 and abs(stl(d['cube_2.stl'])[0]-8000)<1e-2,sorted(d))
    pg.click('#s2Open'); pg.wait_for_timeout(300)
    ok('Opened: one body per solid, plain meshes',J("__mrt.S.bodies.map(b=>b.name).join()")=='cube,ball,rod' and J("__mrt.S.bodies.every(b=>!b.geo.brep)&&__mrt.S.sel.size==3"))
    ok('Colours from the file',J("__mrt.S.bodies.slice(0,2).map(b=>b.color.join()).join(' ')")=='255,0,0 0,0,255')
    pg.click('#bUndo'); pg.wait_for_timeout(200); ok('Undo takes them away',J("__mrt.S.bodies.length")==0)
    pg.select_option('#s2Mode','one'); pg.click('#s2Open'); pg.wait_for_timeout(300); ok('Opened as one body',J("__mrt.S.bodies.map(b=>b.name).join()")=='stp_asm')
    # ---- several files, no file pickers
    J("()=>{window.showSaveFilePicker=window.showDirectoryPicker=undefined}")
    conv(['stp_part.step','stp_asm.step'],0.05)
    with pg.expect_download() as dl: pg.click('#s2Save')
    ok('Two STP files: a zip with two STL',sorted(zipfile.ZipFile(dl.value.path()).namelist())==['stp_asm.stl','stp_part.stl'],dl.value.suggested_filename)
    # ---- stop, broken file
    pg.click('#s2Run'); pg.wait_for_timeout(250); pg.click('#s2Stop'); pg.wait_for_function("s2Stop.style.display=='none'",timeout=5000)
    ok('Stop: told so, nothing to save',pg.is_disabled('#s2Save') and 'dừng' in pg.inner_text('#s2Res'),pg.inner_text('#s2Res'))
    pg.set_input_files('#s2File',[{'name':'bad.stp','mimeType':'text/plain','buffer':b'not a step file'}]); pg.click('#s2Run'); pg.wait_for_function("s2Stop.style.display=='none'",timeout=60000)
    ok('Broken file: a message',pg.is_disabled('#s2Save') and 'bad.stp' in pg.inner_text('#s2Res'),pg.inner_text('#s2Res'))
    pg.set_input_files('#s2File',[{'name':'stp_part.step','mimeType':'text/plain','buffer':open(os.path.join(S,'stp_part.step'),'rb').read()},{'name':'bad.stp','mimeType':'text/plain','buffer':b'not a step file'}]); pg.click('#s2Run'); pg.wait_for_function("s2Stop.style.display=='none'",timeout=60000)
    ok('One good, one broken: the good one can be saved',not pg.is_disabled('#s2Save') and 'bad.stp' in pg.inner_text('#s2Res'))
    pg.click('#bEn'); pg.wait_for_timeout(900); ok('English',pg.inner_text('#s2Run')=='Convert' and 'Solids' in pg.inner_text('#s2Res'))
    ok('No page errors',not errs,errs); b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
