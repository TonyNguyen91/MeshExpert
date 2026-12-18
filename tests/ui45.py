# Browser test: Drawing Workspace — "All in 1 PDF" (and PDF per sheet) finish in reasonable time with several sheets,
# a 6-view and an exploded one among them, at the default 600 dpi / 3x smoothing; one page per sheet, the page count
# shows on the busy box, and the sheet that was open comes back.
# Run: python3 ui45.py <fixtures folder> [path to index.html]
import sys,os,time,subprocess
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html')
fails=0
def ok(name,cond,extra=''):
    global fails
    print(('ok   ' if cond else 'FAIL ')+name+('  '+str(extra) if extra!='' else ''))
    if not cond: fails+=1
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1456,'height':819},offline=True,accept_downloads=True)
    pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('dialog',lambda d: d.accept())
    pg.goto('file://'+os.path.abspath(PAGE))
    pg.evaluate("delete window.showDirectoryPicker")
    ok('Version 1.17.3 shown',pg.evaluate("document.getElementById('appVer').textContent")=='v1.17.3')
    def idle(t=30000): pg.wait_for_function("document.getElementById('busy').style.display!='flex'",timeout=t); pg.wait_for_timeout(200)
    pg.set_input_files('#file',[S+'/block.stl',S+'/cyl.stl',S+'/m_box.stl']); pg.wait_for_function("__mrt.S.bodies.length==3"); idle()
    pg.click('#b_dws'); pg.wait_for_timeout(1600)
    for i in range(2): pg.evaluate("__mrt.dwAct('newSheet')"); pg.wait_for_timeout(1600)
    sh=pg.evaluate("__mrt.dw().doc.sheets.map(s=>s.work.mode)")
    ok('Four sheets, one exploded',len(sh)==4 and 'exp' in sh,sh)
    act=pg.evaluate("__mrt.dw().doc.active")
    o=pg.evaluate("(()=>({dpi:+document.getElementById('v6Dpi').value,ss:+document.getElementById('v6SS').value}))()")
    ok('Default 600 dpi, 3x smoothing',o=={'dpi':600,'ss':3},o)
    got=[]; pg.on('download',lambda d: got.append(d))
    t0=time.time(); seen=set()
    pg.evaluate("document.querySelector('#dwsRibbon button[data-act=pdfAll]').click()")
    while time.time()-t0<180 and not got:
        seen.add(pg.evaluate("document.getElementById('busyText').textContent")); pg.wait_for_timeout(250)
    dt=time.time()-t0
    ok('All in 1 PDF downloads a file within 90 s',bool(got) and dt<90,round(dt,1))
    ok('Busy box counts the pages',any('/ 4' in s for s in seen),sorted(seen))
    if got:
        path='/tmp/ui45_all.pdf'; got[0].save_as(path)
        info=subprocess.run(['pdfinfo',path],capture_output=True,text=True).stdout
        pages=int([l for l in info.splitlines() if l.startswith('Pages:')][0].split()[1])
        ok('One page per sheet',pages==4,pages)
        ok('A3 landscape pages',' 1190.' in info and ' 841.' in info,[l for l in info.splitlines() if 'size' in l])
        r=subprocess.run(['pdftoppm','-r','20','-png',path,'/tmp/ui45_pg'],capture_output=True)
        ok('PDF renders',r.returncode==0)
    idle()
    ok('Back on the sheet that was open',pg.evaluate("__mrt.dw().doc.active")==act)
    n0=len(got); t0=time.time()
    pg.evaluate("__mrt.dwAct('eachPdf')")
    while time.time()-t0<180 and len(got)<n0+4: pg.wait_for_timeout(300)
    ok('PDF per sheet: four files within 90 s',len(got)==n0+4 and time.time()-t0<90,[len(got)-n0,round(time.time()-t0,1)])
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails) if fails else print('ALL OK')
sys.exit(1 if fails else 0)
