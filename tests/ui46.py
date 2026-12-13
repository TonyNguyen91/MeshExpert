# Browser test (v1.9.0): the Onshape bridge. Runs tests/onshape_mock.mjs (static files, the real Worker code under
# Node, a fake Onshape), then: MeshExpert's Onshape button opens onshape.html; sign-in goes through the Worker in its
# own window and comes back; documents / part studios / parts are listed; a part's STEP and STL open in MeshExpert;
# the ticked bodies go back to Onshape as an import; the Client Secret never reaches the page; MeshExpert's own CSP
# still blocks every connection.
# Run: python3 ui46.py <fixtures folder>
import sys,os,time,subprocess,json,urllib.request
from playwright.sync_api import sync_playwright
S=sys.argv[1]; ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
A='http://127.0.0.1:8711'; W='http://127.0.0.1:8712'; O='http://127.0.0.1:8713'
fails=0
def ok(name,cond,extra=''):
    global fails
    print(('ok   ' if cond else 'FAIL ')+name+('  '+str(extra) if extra!='' else ''))
    if not cond: fails+=1
srv=subprocess.Popen(['node',os.path.join(ROOT,'tests','onshape_mock.mjs'),ROOT,os.path.join(S,'out.step')],stdout=subprocess.PIPE)
srv.stdout.readline()
def olog(): return json.load(urllib.request.urlopen(O+'/_log'))
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1456,'height':819})
    pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('dialog',lambda d: d.accept())
    pg.goto(A+'/index.html')
    ok('Version 1.9.0',pg.evaluate("document.getElementById('appVer').textContent")=='v1.9.0')
    csp=pg.evaluate("document.querySelector('meta[http-equiv=Content-Security-Policy]').content")
    ok("MeshExpert CSP still connect-src 'none'","connect-src 'none'" in csp)
    pg.evaluate("localStorage.setItem('mrtOsWorker','"+W+"')")
    def idle(t=60000): pg.wait_for_function("document.getElementById('busy').style.display!='flex'",timeout=t); pg.wait_for_timeout(300)
    with pg.expect_popup() as pi: pg.click('#bOnshape')
    br=pi.value; br.wait_for_load_state(); berr=[]; br.on('pageerror',lambda e: berr.append(str(e)))
    ok('Bridge opened, not signed in',br.text_content('#who')=='Chưa kết nối' and br.is_visible('#bLogin'))
    with br.expect_popup() as li: br.click('#bLogin')
    lw=li.value
    br.wait_for_function("document.getElementById('who').textContent.indexOf('Test User')>=0",timeout=15000)
    lw.wait_for_event('close',timeout=5000) if not lw.is_closed() else None
    ok('Signed in through the Worker; sign-in window closed',lw.is_closed() and 'Test User' in br.text_content('#who'))
    tok=br.evaluate("JSON.parse(localStorage.getItem('mrtOsTok'))")
    ok('Page holds tokens, never the secret',tok['a']=='AT1' and tok['r']=='RT1' and 'csecret' not in br.content() and 'csecret' not in json.dumps(tok))
    tk=[e for e in olog() if e['p']=='/oauth/token']
    ok('Token exchange carried the secret server side',len(tk)==1 and 'client_secret=csecret' in tk[0]['body'])
    br.wait_for_selector('li.doc'); ok('Documents listed',br.locator('li.doc').count()==2)
    br.click('li.doc >> text=Gear box'); br.wait_for_selector('.part')
    ok('Parts listed',br.locator('.part').count()==2,br.locator('.part').count())
    n0=pg.evaluate("__mrt.S.bodies.length")
    br.click('.part:has-text("Housing") >> text=STEP')
    pg.wait_for_function("__mrt.S.bodies.length>"+str(n0),timeout=60000); idle()
    n1=pg.evaluate("__mrt.S.bodies.length")
    ok('STEP part opened in MeshExpert',n1>n0,(n0,n1))
    ok('STEP opened as B-rep',pg.evaluate("__mrt.S.bodies.some(b=>b.geo&&b.geo.brep)"))
    tr=[e for e in olog() if e['p']=='/api/v6/partstudios/d/D1/w/W1/e/E1/translations']
    ok('Export asked for that part as STEP',len(tr)==1 and json.loads(tr[0]['body']).get('partIds')=='JHD' and json.loads(tr[0]['body']).get('formatName')=='STEP')
    br.click('.part:has-text("Pin") >> text=STL')
    pg.wait_for_function("__mrt.S.bodies.some(b=>b.name=='Pin')",timeout=30000); idle()
    ok('STL part opened (redirect followed with the token)',pg.evaluate("__mrt.S.bodies.find(b=>b.name=='Pin').geo.indices.length")==12)
    # a STEP opened from a file is not a sketch solid, so it goes back as STL (same rule as the STEP (solid) button)
    pg.evaluate("__mrt.S.sel.clear(); __mrt.S.sel.add(__mrt.S.bodies[0])")
    br.click('#bTake'); br.wait_for_function("/Sẵn sàng: .*\\.stl/.test(document.getElementById('outInfo').textContent)",timeout=30000)
    ok('Opened STEP handed over as STL',True,br.text_content('#outInfo'))
    # send back a sketch solid (40 x 30 x 20 box): goes as STEP
    def uv(u,v): return pg.evaluate("p=>{const f=__mrt.S.sk.frame,w=[f.o[0]+p[0]*f.u[0]+p[1]*f.v[0],f.o[1]+p[0]*f.u[1]+p[1]*f.v[1],f.o[2]+p[0]*f.u[2]+p[1]*f.v[2]];const q=__mrt.project(w);const r=document.getElementById('gl').getBoundingClientRect();return [q[0]+r.left,q[1]+r.top]}",[u,v])
    def click(u,v): q=uv(u,v); pg.mouse.move(*q); pg.wait_for_timeout(30); pg.mouse.click(*q); pg.wait_for_timeout(50)
    pg.click('#bSketch'); pg.click('#skplane [data-pl=top]'); pg.wait_for_timeout(200)
    pg.evaluate("(()=>{const c=__mrt.cam();c.zoom=60;c.target=[20,15,0];})()"); pg.uncheck('#skGrid')
    pg.click('#sktools [data-sk=rect]'); click(0,0); click(40,30)
    pg.keyboard.press('Escape'); pg.click('#skOk'); pg.wait_for_timeout(200)
    pg.click('#sketchList .srow:nth-child(1)'); pg.keyboard.press('e'); pg.wait_for_timeout(200)
    pg.fill('#fDepth','20'); pg.dispatch_event('#fDepth','input'); pg.wait_for_timeout(200)
    pg.click('#fOk'); idle()
    pg.evaluate("__mrt.S.sel.clear(); __mrt.S.sel.add(__mrt.S.bodies[__mrt.S.bodies.length-1])")
    br.click('#bTake'); br.wait_for_function("/\\.step/.test(document.getElementById('outInfo').textContent)",timeout=30000)
    ok('MeshExpert handed over a STEP',br.text_content('#outInfo').find('.step')>0,br.text_content('#outInfo'))
    br.click('#bUp')
    try: br.wait_for_selector('#upInfo a',timeout=20000)
    except Exception: print(br.text_content('#log'))
    ok('Import link points at the new element',br.get_attribute('#upInfo a','href')=='https://cad.onshape.com/documents/D1/w/W1/e/E9')
    up=[e for e in olog() if e['p']=='/api/v6/translations/d/D1/w/W1' and e['m']=='POST']
    ok('Upload was multipart with a STEP file',len(up)==1 and up[0]['ct'].startswith('multipart/form-data') and up[0]['n']>1000)
    # a mesh body goes as STL
    pg.evaluate("__mrt.S.sel.clear(); __mrt.S.sel.add(__mrt.S.bodies.find(b=>b.name=='Pin'))")
    br.click('#bTake'); br.wait_for_function("document.getElementById('outInfo').textContent.indexOf('Pin.stl')>=0",timeout=10000)
    ok('Mesh body handed over as STL',True)
    pg.evaluate("__mrt.S.sel.clear()")
    br.click('#bTake'); br.wait_for_function("document.getElementById('outInfo').className=='er'",timeout=10000)
    ok('Nothing ticked: error shown',True)
    r=br.evaluate("fetch('"+W+"/refresh',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({refresh_token:'RT1'})}).then(r=>r.json())")
    ok('Refresh through the Worker',r.get('access_token')=='AT2')
    bad=br.evaluate("fetch('"+W+"/api/v6/documents',{headers:{Authorization:'Bearer AT1'}}).then(r=>r.status)")
    ok('Allowed origin can call the API',bad==200)
    other=ctx.new_page(); other.goto('http://localhost:8711/onshape.html')
    blocked=other.evaluate("fetch('"+W+"/api/v6/documents',{headers:{Authorization:'Bearer AT1'}}).then(r=>'open',e=>'blocked')")
    ok('Other web sites are refused',blocked=='blocked')
    ok('No page errors',not errs and not berr,errs+berr)
    b.close()
finally:
  srv.terminate()
print('FAILURES:',fails); sys.exit(1 if fails else 0)
