# Browser test (v1.36.0): every long command shows progress.
# - the bar on the busy box keeps moving while the page itself is computing, also with "animation effects" off
# - percent, time passed and time left; never backwards; an error closes the box
# - commands that used to stop the page without a word (STL / ZIP / merged STL, session save, duplicate session, merge
#   bodies, first drawing of a big mesh) come up behind the box when the mesh is big, and stay instant when it is small
# - background work (Drawing preview) shows the small note
# Run: python3 ui69.py <fixtures folder> [path to index.html] [folder for screenshots]
import sys,os,struct,math,tempfile,zipfile,time
from array import array
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[3] if len(sys.argv)>3 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
TMP=tempfile.mkdtemp()
def ball(path,n,m,cx):          # closed sphere, 2*m*(n-1) triangles
    P=[[(cx+10*math.sin(math.pi*i/n)*math.cos(2*math.pi*j/m),10*math.sin(math.pi*i/n)*math.sin(2*math.pi*j/m),10*math.cos(math.pi*i/n)) if 0<i<n else (cx,0.0,10.0 if i==0 else -10.0) for j in range(m)] for i in range(n+1)]
    out=[]; pk=struct.Struct('<12fH').pack
    for i in range(n):
        for j in range(m):
            a,b,c,d=P[i][j],P[i+1][j],P[i+1][(j+1)%m],P[i][(j+1)%m]
            if i<n-1: out.append(pk(0,0,0,*a,*b,*c,0))
            if i>0: out.append(pk(0,0,0,*a,*c,*d,0))
    open(path,'wb').write(b'\0'*80+struct.pack('<I',len(out))+b''.join(out)); return len(out)
n1=ball(TMP+'/big1.stl',400,500,0); ball(TMP+'/big2.stl',400,500,25)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    # ---- the bar moves while the page is blocked
    for rm in ('no-preference','reduce'):
        pg=b.new_context(viewport={'width':900,'height':600},reduced_motion=rm).new_page(); pg.goto('file://'+os.path.abspath(PAGE))
        c=pg.context.new_cdp_session(pg); fr=[]
        def on(e): fr.append((e['metadata']['timestamp'],e['data'])); c.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
        c.on('Page.screencastFrame',on); c.send('Page.startScreencast',{'format':'png'})
        r=pg.evaluate("""()=>new Promise(res=>{const b=document.getElementById('busy');b.style.display='flex';requestAnimationFrame(()=>setTimeout(()=>{const a=Date.now();while(Date.now()-a<2500);res([a/1000,Date.now()/1000])},0))})""")
        pg.wait_for_timeout(200); d={x[1] for x in fr if r[0]+.3<x[0]<r[1]-.1}
        ok('Page blocked 2.5 s ('+rm+'): the bar keeps moving',len(d)>=4,len(d)); c.send('Page.stopScreencast'); pg.wait_for_timeout(300); pg.close()
    cx=b.new_context(viewport={'width':1600,'height':900},offline=True,accept_downloads=True); pg=cx.new_page(); J=pg.evaluate; pg.set_default_timeout(90000)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.add_init_script("window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;window.showDirectoryPicker=undefined")
    pg.goto('file://'+os.path.abspath(PAGE)); ok('Version 1.36.0',J("document.getElementById('appVer').textContent")=='v1.36.0')
    # every state of the box: text, percent, width of the bar; painted = still there one frame later
    J("""()=>{window.LOG=[];const b=document.getElementById('busy'),i=document.querySelector('#bar i'),t=document.getElementById('busyText');
      const f=()=>{if(b.style.display=='flex')LOG.push([t.textContent,parseFloat(i.style.width)||0])};
      new MutationObserver(f).observe(b,{attributes:true,subtree:true,childList:true})}""")
    def idle(): pg.wait_for_function("document.getElementById('busy').style.display!='flex'"); pg.wait_for_timeout(150)
    def log(): r=J("LOG.splice(0)"); return r
    def mono(l,t=''): w=[x[1] for x in l if t in x[0]]; return all(a<=b2+1e-6 for a,b2 in zip(w,w[1:]))
    # ---- small mesh: nothing in the way
    pg.set_input_files('#file',[S+'/m_plate.stl']); pg.wait_for_function("__mrt.S.bodies.length==1"); idle(); J("__mrt.S.sel.add(__mrt.S.bodies[0])"); log()
    with pg.expect_download() as d: J("document.getElementById('bStl').click()")
    ok('Small mesh: STL at once, no box',os.path.getsize(d.value.path())==os.path.getsize(S+'/m_plate.stl') and not log())
    J("(()=>{window.confirm=()=>true;document.getElementById('bClear').click()})()")
    # ---- big meshes
    pg.set_input_files('#file',[TMP+'/big1.stl',TMP+'/big2.stl']); pg.wait_for_function("__mrt.S.bodies.length==2"); idle(); l=log(); w=[x[1] for x in l if 'big' in x[0]]
    ok('Open: percent goes up, never back',len(set(w))>=5 and mono(l,'big') and max(w)>85,sorted(set(w))[:12])
    ok('First drawing of a big mesh behind the box',any('Đang dựng hình 3D' in x[0] for x in l))
    J("__mrt.S.bodies.forEach(b=>__mrt.S.sel.add(b))")
    def dl(btn):
        log()
        with pg.expect_download() as d: J("(i)=>document.getElementById(i).click()",btn)
        q=d.value.path(); idle(); return q,log()
    q,l=dl('bMerge'); ok('Merged STL: box, right file',any('Đang xuất STL' in x[0] for x in l) and os.path.getsize(q)==84+50*2*n1,os.path.getsize(q))
    q,l=dl('bZip'); z=zipfile.ZipFile(q); ok('ZIP: box with 1 / 2, 2 / 2; the ZIP is sound',any('2 / 2' in x[0] for x in l) and z.testzip() is None and len(z.namelist())==2,z.namelist())
    pg.once('dialog',lambda x: x.accept('p.mrtl')); q,l=dl('bSaveSes'); ok('Save session: box',any('Đang lưu phiên' in x[0] for x in l) and os.path.getsize(q)>2*n1*12,os.path.getsize(q)); ses=TMP+'/p.mrtl'; os.replace(q,ses)
    J("document.getElementById('sesDup').click()"); pg.wait_for_function("__mrt.tabs().list.length==2"); idle(); l=log()
    ok('Duplicate session: box, both bodies there',any('Đang nhân bản phiên' in x[0] for x in l) and J("__mrt.S.bodies.length")==2)
    J("__mrt.S.bodies.forEach(b=>__mrt.S.sel.add(b));document.getElementById('bJoin').click()"); pg.wait_for_function("__mrt.S.bodies.length==1"); idle(); l=log()
    ok('Merge bodies: box',any('Đang gộp body' in x[0] for x in l) and J("__mrt.S.bodies[0].geo.indices.length/3")==2*n1)
    J("document.getElementById('bSplit').click()"); pg.wait_for_function("__mrt.S.bodies.length==2"); idle(); l=log(); w=sorted({x[1] for x in l if 'Đang tách' in x[0]}); ok('Split: percent inside one body',any(5<x<95 for x in w),w)
    J("document.getElementById('bCol').click()"); pg.wait_for_function("__mrt.S.col"); idle(); l=log(); ok('Collision: finishes, box closed',J("__mrt.S.col.nBodies")==2)
    # ---- time left
    J("__mrt.S.bodies.forEach(b=>__mrt.S.sel.add(b))")
    J("""()=>{window.META=[];new MutationObserver(()=>META.push(['busyPct','busyEl','busyEta'].map(i=>document.getElementById(i).textContent))).observe(document.getElementById('busyMeta'),{childList:true,subtree:true,characterData:true})}""")
    J("(()=>{const e=document.getElementById('dynRes');e.max=2000;e.value=700;e.dispatchEvent(new Event('input'));document.getElementById('dynRun').click()})()")
    if SHOT:
        try: pg.wait_for_function("document.getElementById('busyEta').textContent!=''",timeout=20000); pg.screenshot(path=SHOT+'/khung-progress.png')
        except Exception as e: print('no shot',e)
    idle(); m=J("META"); ok('Dynamesh: percent and time passed',any(x[0].endswith('%') and x[1].endswith(' s') for x in m)); ok('... and time left',any('còn khoảng' in x[2] for x in m),[x for x in m if x[2]][:1])
    ok('Box closed for good',J("document.getElementById('busy').style.display")=='none')
    # ---- a broken file: the box goes away, the error shows
    open(TMP+'/bad.mrtl','wb').write(b'x'*50); pg.set_input_files('#file',[TMP+'/bad.mrtl']); pg.wait_for_function("document.getElementById('errBox').classList.contains('on')"); idle(); ok('Broken file: error, box closed',J("document.getElementById('busy').style.display")=='none')
    J("document.getElementById('errX').click()")
    pg.set_input_files('#file',[ses]); pg.wait_for_function("__mrt.tabs().list.length==3&&__mrt.S.bodies.length==2"); idle(); ok('Session saved behind the box opens again',J("__mrt.S.bodies.every(b=>b.geo.indices.length/3==%d)"%n1))
    # ---- drawing
    J("window.LV=[];new MutationObserver(()=>{const e=document.getElementById('live');LV.push([e.style.display,document.getElementById('liveText').textContent])}).observe(document.getElementById('live'),{attributes:true,subtree:true,childList:true})")
    J("__mrt.dwOpen()"); pg.wait_for_function("__mrt.v6().nprev>0"); pg.wait_for_function("document.getElementById('live').style.display!='flex'"); lv=J("LV")
    ok('Drawing preview: small note, gone when done',any(x[0]=='flex' and 'bản vẽ' in x[1] for x in lv),lv[:2])
    J("(()=>{const e=document.getElementById('v6Dpi');e.value=100;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))})()"); pg.wait_for_timeout(1500); log()
    with pg.expect_download() as d: J("document.getElementById('v6Save').click()")
    idle(); l=log(); w=sorted({x[1] for x in l}); ok('Drawing export: percent view by view',len(w)>=4 and mono(l),w)
    ok('No page errors',not errs,errs); b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
