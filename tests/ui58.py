# Browser test (v1.25.0): Drawing — camera button of a sheet in the Drawing Tree: off = the sheet is left out of the
# exports that take every sheet (Per Sheet PNG / JPG / PDF, All in 1 PDF); This Sheet still exports the open sheet.
# Run: python3 ui58.py <fixtures folder> [path to index.html]
import sys,os,re,time
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else ''));  fails+= (not c); sys.stdout.flush()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True,accept_downloads=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('dialog',lambda d: d.accept())
    got=[]; pg.on('download',lambda d: got.append(d))
    J=lambda e: pg.evaluate(e)
    pg.goto('file://'+os.path.abspath(PAGE)); J("delete window.showDirectoryPicker")
    ok('Version 1.25.0',J("document.getElementById('appVer').textContent")=='v1.25.0')
    pg.set_input_files('#file',[S+'/steps.stl',S+'/boss.stl']); pg.wait_for_function("__mrt.S.bodies.length==2"); pg.wait_for_timeout(300)
    pg.click('#b_dws'); pg.wait_for_function("(__mrt.v6().nprev||0)>=1",timeout=60000); pg.wait_for_timeout(500)
    J("__mrt.dwAct('newSheet')"); pg.wait_for_timeout(1000)
    def dpi():   # 100 dpi on every sheet: the default 600 takes long without a graphics card
        for i in range(J("__mrt.dw().doc.sheets.length")):
            J("document.querySelectorAll('#dwsTabsS .dwsTab')[%d].click()"%i); pg.wait_for_timeout(700)
            J("(()=>{const e=document.getElementById('v6Dpi');e.value='100';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()"); pg.wait_for_timeout(700)
    dpi()
    cam=lambda i: pg.locator('#dwsTree .dwsNode.sheet .cam').nth(i)
    flags=lambda: J("__mrt.dw().doc.sheets.map(s=>!!s.noExp)")
    def export(act,n):
        k=len(got); t0=time.time(); J("document.querySelector('#dwsRibbon button[data-act=%s]').click()"%act)
        for _ in range(400):
            pg.wait_for_timeout(200)
            if len(got)>=k+n and J("document.getElementById('busy').style.display!='flex'"): break
        pg.wait_for_timeout(1200)   # one more file would come by now
        print('     ',act,round(time.time()-t0,1),'s')
        return [d.suggested_filename for d in got[k:]]
    def pages(d): return len(re.findall(rb'/Type /Page /',open(d.path(),'rb').read()))
    ok('A camera on every sheet, all on',pg.locator('#dwsTree .dwsNode.sheet .cam').count()==3 and flags()==[False]*3)
    act=J("__mrt.dw().doc.active")
    cam(1).click(); pg.wait_for_timeout(200)
    ok('Click switches it off, the open sheet does not change',flags()==[False,True,False] and J("__mrt.dw().doc.active")==act,flags())
    ok('Off state shown in the tree and on the sheet tab',J("document.querySelectorAll('#dwsTree .cam.off').length")==1 and J("document.querySelectorAll('#dwsTabsS .dwsTab.noexp').length")==1)
    pg.screenshot(path='/tmp/ui58_ui.png')
    f=export('eachPng',2); ok('PNG per sheet skips it',f==['Dimension.png','Sheet 3.png'],f)
    f=export('eachJpg',2); ok('JPG per sheet skips it',f==['Dimension.jpg','Sheet 3.jpg'],f)
    f=export('eachPdf',2); ok('PDF per sheet skips it',f==['Dimension.pdf','Sheet 3.pdf'],f)
    f=export('pdfAll',1); ok('All in 1 PDF has two pages',len(f)==1 and pages(got[-1])==2,f)
    ok('Back on the sheet that was open',J("__mrt.dw().doc.active")==act)
    J("__mrt.sesRoundTrip()"); pg.wait_for_timeout(1500)
    ok('Kept through session save / open',flags()==[False,True,False],flags())
    pg.locator('#dwsTree .dwsNode.sheet').nth(1).locator('.nm').click(); pg.wait_for_timeout(1000)
    f=export('png',1); ok('This Sheet still exports the open sheet',f==['Exploded.png'],f)
    pg.keyboard.press('Control+d'); pg.wait_for_timeout(1000)
    ok('A duplicate keeps the state',flags()==[False,True,True,False],flags())
    cam(0).click(); cam(3).click(); pg.wait_for_timeout(200)
    ok('All off: nothing is exported',flags()==[True]*4 and export('pdfAll',0)==[] and export('eachPng',0)==[])
    cam(1).dblclick(); pg.wait_for_timeout(300)
    ok('Double click on the camera does not rename',pg.locator('#dwsTree input').count()==0 and flags()==[True]*4)
    for i in range(4): cam(i).click(); pg.wait_for_timeout(100)
    f=export('pdfAll',1); ok('All on again: every sheet exported',flags()==[False]*4 and pages(got[-1])==4,f)
    ok('No page errors',not errs,errs)
    b.close()
print('ALL OK' if not fails else 'FAILS %d'%fails)
sys.exit(1 if fails else 0)
