# Browser test (v1.18.3): Settings > General slider for the rest time before the drawing is drawn sharp again.
# - default 1.5 s, 0.2 - 5 s, kept after a reload, double-click = default; the drawing really waits that long
# Run: python3 ui56.py <fixtures folder> [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
# zoom with the wheel, then time until the preview is rendered again at the new size
REST="""()=>new Promise(r=>{const v=document.getElementById('v6Prev'),k=__mrt.v6().prev.k,t=performance.now(),q=v.getBoundingClientRect();
for(let i=0;i<5;i++)v.dispatchEvent(new WheelEvent('wheel',{deltaY:-240,clientX:q.left+q.width/2,clientY:q.top+q.height/2,bubbles:true,cancelable:true}));
const f=()=>{const p=__mrt.v6().prev;if(p&&p.k!==k)r(performance.now()-t);else if(performance.now()-t>12000)r(-1);else setTimeout(f,20)};f()})"""
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_context(viewport={'width':1500,'height':900},offline=True).new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    val=lambda: (pg.input_value('#dwRest'),pg.inner_text('#dwRestV'))
    def start():
        pg.goto('file://'+os.path.abspath(PAGE)); pg.wait_for_timeout(300)
    def sett(): pg.click('#bSet'); pg.wait_for_timeout(100)
    def put(v): pg.fill('#dwRest',v); pg.dispatch_event('#dwRest','input')
    def measure():
        pg.set_input_files('#file',[os.path.join(S,'block.stl')]); pg.wait_for_function("__mrt.S.bodies.length>0",timeout=30000)
        pg.click('#b_dws'); pg.wait_for_function("(__mrt.v6().nprev||0)>=1",timeout=60000); pg.wait_for_timeout(1500)
        return pg.evaluate(REST)
    start(); sett()
    ok('Version 1.18.3',pg.inner_text('#appVer')=='v1.18.3')
    ok('Slider in Settings > General, default 1.5 s',pg.is_visible('#dwRest') and val()==('1.5','1.5 s'),val())
    ok('Row fits the dialog',pg.evaluate("setdlg.scrollWidth<=setdlg.clientWidth+1"))
    put('0.5'); start(); sett(); ok('Kept after a reload',val()==('0.5','0.5 s'),val())
    a=measure(); ok('0.5 s: drawn again after at least 0.5 s',a>=490,round(a))
    start(); sett(); put('4'); c=measure(); ok('4 s: the drawing waits longer',c>=3990 and c-a>2500,round(c))
    start(); sett(); pg.dblclick('#dwRest'); ok('Double-click = 1.5 s',val()==('1.5','1.5 s'),val())
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
