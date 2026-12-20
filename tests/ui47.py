# Browser test (v1.11.0): Drawing effects common to every sheet, or the sheet's own (Effects tab > Apply to).
# - an effect changed on a sheet on common settings goes to every such sheet, a new sheet too, both drawing types
# - This Sheet: the sheet keeps its own values, common changes do not reach it; Common: it takes the common values
# - kept through a session save / open; documents saved before keep their look (a sheet with other values = own)
# Run: python3 ui47.py <fixtures folder> [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else ''));  fails+= (not c)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('dialog',lambda d: d.accept())
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.18.1',pg.evaluate("document.getElementById('appVer').textContent")=='v1.18.1')
    pg.set_input_files('#file',[S+'/steps.stl',S+'/boss.stl']); pg.wait_for_function("__mrt.S.bodies.length==2"); pg.wait_for_timeout(300)
    pg.click('#b_dws'); pg.wait_for_function("(__mrt.v6().nprev||0)>=1",timeout=60000); pg.wait_for_timeout(500)
    pg.click('#dwsTabs [data-k=fx]'); pg.wait_for_timeout(300)
    J=lambda e: pg.evaluate(e)
    fx=lambda: J("__mrt.dw().doc.sheets.map(s=>[!!s.fxOwn,s.work.cfg['6v'].v6FxAs,s.work.cfg.exp.v6FxAs])")
    on=lambda: J("[...document.querySelectorAll('#dwsRibbon [data-fxm].on')].map(b=>b.dataset.fxm)")
    tab=lambda i: (J("document.querySelectorAll('#dwsTabsS .dwsTab')[%d].click()"%i), pg.wait_for_timeout(800))
    def setv(k,v): J("(()=>{const e=document.getElementById('%s');e.value='%s';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()"%(k,v)); pg.wait_for_timeout(700)
    ok('Apply to group first, Common on',J("document.querySelector('#dwsRibbon .rpage.on .zpal .zph').textContent")=='Áp dụng' and on()==['com'],on())
    setv('v6FxAs','40')
    ok('Common change reaches every sheet, both types',fx()==[[False,'40','40'],[False,'40','40']],fx())
    J("__mrt.dwAct('newSheet')"); pg.wait_for_timeout(700)
    ok('New sheet takes the common effects',fx()[2]==[False,'40','40'] and J("document.getElementById('v6FxAs').value")=='40',fx())
    pg.click('#dwsRibbon [data-fxm=own]'); pg.wait_for_timeout(300); setv('v6FxAs','70')
    ok('This Sheet: own values only on it',fx()==[[False,'40','40'],[False,'40','40'],[True,'70','70']] and on()==['own'],fx())
    tab(0); setv('v6FxAs','20')
    ok('Common change skips the sheet with its own',fx()==[[False,'20','20'],[False,'20','20'],[True,'70','70']] and on()==['com'],fx())
    tab(2)
    ok('Own sheet shows its own values',J("document.getElementById('v6FxAs').value")=='70' and on()==['own'])
    pg.click('#dwsRibbon [data-fxm=com]'); pg.wait_for_timeout(500)
    ok('Back to Common takes the common values',fx()[2]==[False,'20','20'] and J("document.getElementById('v6FxAs').value")=='20' and on()==['com'],fx())
    pg.click('#dwsRibbon [data-fxm=own]'); pg.wait_for_timeout(300); setv('v6FxAs','55')
    J("__mrt.sesRoundTrip()"); pg.wait_for_timeout(1500)
    ok('Kept through session save / open',fx()==[[False,'20','20'],[False,'20','20'],[True,'55','55']] and J("__mrt.dw().doc.fx.v6FxAs")=='20',fx())
    J("""(()=>{const d=JSON.parse(JSON.stringify(__mrt.dw().doc));delete d.fx;d.sheets.forEach(s=>delete s.fxOwn);d.sheets.length=2;d.active=d.sheets[0].id;d.sheets[1].work.cfg.exp.v6FxAs='33';d.sheets[1].work.cfg['6v'].v6FxAs='33';__mrt.dwLoad(d)})()"""); pg.wait_for_timeout(800)
    ok('Older document: other values become own values',J("__mrt.dw().doc.sheets.map(s=>!!s.fxOwn)")==[False,True] and J("__mrt.dw().doc.fx.v6FxAs")=='20')
    ok('No page errors',not errs,errs)
    b.close()
print('ALL OK' if not fails else 'FAILS %d'%fails)
