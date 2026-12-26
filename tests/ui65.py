# Browser test (v1.24.3): "Back to Original Mesh" at the right end of the Mesh Tools tab.
# - last button of the tab, against the right edge of the ribbon, at every width and in both languages
# - after Decimate / Dynamesh / Smooth the ticked bodies get their first mesh back, where they stand now; the others are left alone
# - one Undo step; nothing changed or nothing ticked: no Undo step
# Run: python3 ui65.py <fixtures folder> [path to index.html] [folder for screenshots]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[3] if len(sys.argv)>3 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_context(viewport={'width':1920,'height':1000},offline=True).new_page(); J=pg.evaluate; pg.set_default_timeout(60000)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE)); ok('Version 1.24.3',J("document.getElementById('appVer').textContent")=='v1.24.3')
    ok('Hidden on Home',not J("!!bOrig.offsetParent"))
    pg.click('#rtabs [data-tab=mesh]')
    EDGE="(()=>{const P=document.querySelector('#ribbon .rpage.on'),B=[...P.querySelectorAll('button')],r=bOrig.getBoundingClientRect(),q=ribbon.getBoundingClientRect();return {last:B[B.length-1]===bOrig&&B.every(x=>x===bOrig||x.getBoundingClientRect().right<=r.left),gap:q.right-r.right,fit:P.scrollWidth<=P.clientWidth+1}})()"
    for lang in ['#bEn','#bVi']:
        pg.click(lang)
        for w in [1920,1366,1024]:
            pg.set_viewport_size({'width':w,'height':1000}); pg.wait_for_timeout(200); e=J(EDGE)
            ok('Right end of the tab, '+lang+' '+str(w),e['last'] and 0<=e['gap']<16 and e['fit'],e)
    pg.set_viewport_size({'width':1920,'height':1000})
    ST="document.getElementById('status').textContent"; N="__mrt.S.bodies.map(b=>b.geo.indices.length/3)"; UN="!document.getElementById('bUndo').disabled"
    pg.set_input_files('#file',[S+'/m_plate.stl',S+'/m_peg.stl']); pg.wait_for_function("__mrt.S.bodies.length==2")
    n0=J(N); J("window.o=__mrt.S.bodies.map(b=>[b.geo,b.geo.positions.slice()])")
    SAME="(i)=>{const g=__mrt.S.bodies[i].geo;return g===o[i][0]&&g.positions.every((v,k)=>v===o[i][1][k])}"
    J("__mrt.S.sel.clear()"); pg.click('#bOrig'); ok('Nothing ticked: says so','tick' in J(ST).lower(),J(ST))
    J("__mrt.S.bodies.forEach(b=>__mrt.S.sel.add(b))"); was=J("__mrt.S.bodies.length"); pg.click('#bOrig')
    ok('Unchanged mesh: says so','đang là mesh gốc' in J(ST),J(ST))
    pg.click('#ribbon .mtb[data-pop=dyn]'); pg.fill('#dynRes','64'); pg.dispatch_event('#dynRes','input'); pg.click('#dynRun')
    pg.wait_for_function("document.getElementById('dynRes2').textContent.length>0"); n1=J(N); ok('Dynamesh changed both',n1[0]!=n0[0] and n1[1]!=n0[1],(n0,n1))
    pg.click('#ribbon .mtb[data-pop=smo]'); pg.click('#smRun'); pg.wait_for_function("document.getElementById('smRes').textContent.length>0")
    pg.click('#ribbon .mtb[data-pop=dec]'); pg.click('#bApply'); pg.wait_for_function("(n)=>__mrt.S.bodies.every((b,i)=>b.geo.indices.length/3<n[i])&&getComputedStyle(document.getElementById('busy')).display=='none'",arg=n1); n2=J(N); ok('Decimate after that',n2[0]<n1[0],n2)
    if SHOT: pg.screenshot(path=SHOT+'/truoc.png')
    # moved since: it must stay there; only the first body ticked
    J("(()=>{const m=__mrt.S.bodies[0].matrix;m[12]+=7;m[14]+=3;__mrt.S.sel.delete(__mrt.S.bodies[1])})()"); m0=J("__mrt.S.bodies[0].matrix")
    pg.click('#bOrig'); ok('Ticked body: first mesh back, exactly',J(SAME,0),J(N))
    ok('It stays where it is',J("__mrt.S.bodies[0].matrix")==m0); ok('Other body left alone',J(N)[1]==n2[1]); ok('Message','1 body' in J(ST),J(ST))
    pg.wait_for_timeout(300)
    if SHOT: pg.screenshot(path=SHOT+'/sau.png')
    pg.click('#bUndo'); ok('One Undo step brings the edited mesh back',J(N)==n2,J(N))
    pg.click('#bRedo'); ok('Redo: original again',J(SAME,0))
    J("__mrt.S.bodies.forEach(b=>__mrt.S.sel.add(b))"); pg.click('#pop_dec #bReset'); ok('Same from the Decimate dialog',J(SAME,0) and J(SAME,1),J(N))
    ok('No page errors',not errs,errs); ok('No error box',not J("!!document.getElementById('errBox').offsetParent"))
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
