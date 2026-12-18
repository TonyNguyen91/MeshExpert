# Browser test (v1.18.0): Mesh Tools tab beside Home.
# - Decimate, Dynamesh, Segment tool and Mesh -> STEP are hidden on Home and shown on the Mesh Tools tab
# - the tab's ribbon buttons bring each panel into view and mark it
# - the tab is remembered after a reload; its name follows the language
# Run: python3 ui55.py [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
PAGE=sys.argv[1] if len(sys.argv)>1 and sys.argv[1] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else ''));  fails+= (not c); sys.stdout.flush()
SECS=['decSec','dynSec','segSec','m2sSec']
VIS="(k=>!!document.getElementById(k).offsetParent)"
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1920,'height':1000},offline=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.18.0',pg.evaluate("document.getElementById('appVer').textContent")=='v1.18.0')
    tabs=pg.evaluate("[...document.querySelectorAll('#rtabs .rtab')].map(b=>b.dataset.tab)")
    ok('Mesh tab right after Home',tabs[:2]==['home','mesh'],tabs)
    ok('Home: the four mesh tools are hidden',all(not pg.evaluate(VIS,k) for k in SECS))
    ok('Home: Bodies list still shown',pg.evaluate("!!document.querySelector('#leftScroll > .sec').offsetParent"))
    pg.click('#rtabs [data-tab=mesh]'); pg.wait_for_timeout(200)
    ok('Mesh tab on',pg.evaluate("document.querySelector('#rtabs [data-tab=mesh]').classList.contains('on')&&document.querySelector('#ribbon .rpage[data-page=mesh]').classList.contains('on')"))
    ok('Mesh tab: the four tools are shown',all(pg.evaluate(VIS,k) for k in SECS))
    ok('Mesh tab: order Decimate, Dynamesh, Segment, Mesh -> STEP',pg.evaluate("(()=>{const s=[...document.querySelectorAll('#leftScroll > .sec.mtab')].map(x=>x.id);return s.join()})()")==','.join(SECS))
    ok('Home ribbon hidden on the Mesh tab',not pg.evaluate("!!document.querySelector('#ribbon .rpage[data-page=home]').offsetParent"))
    ok('Four ribbon buttons',pg.evaluate("[...document.querySelectorAll('#ribbon .rpage[data-page=mesh] .mtb')].map(b=>b.dataset.sec).join()")==','.join(SECS))
    pg.click('#ribbon .mtb[data-sec=m2sSec]'); pg.wait_for_timeout(700)
    ok('Button marks its panel',pg.evaluate("document.getElementById('m2sSec').classList.contains('mfocus')&&document.querySelector('.mtb[data-sec=m2sSec]').classList.contains('on')&&!document.getElementById('decSec').classList.contains('mfocus')"))
    ok('Button scrolls the panel into view',pg.evaluate("(()=>{const r=document.getElementById('m2sSec').getBoundingClientRect(),l=document.getElementById('leftScroll').getBoundingClientRect();return r.top>=l.top-2&&r.top<l.bottom})()"))
    ok('Ribbon fits at 1920 px',pg.evaluate("(()=>{const p=document.querySelector('#ribbon .rpage.on');return p.scrollWidth<=p.clientWidth+1})()"))
    pg.click('#bEn'); pg.wait_for_timeout(100)
    ok('Tab name in English',pg.inner_text('#rtabs [data-tab=mesh]').strip()=='Mesh Tools')
    pg.click('#bVi'); pg.wait_for_timeout(100)
    ok('Tab name in Vietnamese',pg.inner_text('#rtabs [data-tab=mesh]').strip()=='Xử lý Mesh')
    pg.reload(); pg.wait_for_timeout(500)
    ok('Mesh tab kept after reload',pg.evaluate("document.body.classList.contains('tabMesh')") and pg.evaluate(VIS,'segSec'))
    pg.click('#rtabs [data-tab=home]'); pg.wait_for_timeout(100)
    ok('Back on Home: tools hidden again',all(not pg.evaluate(VIS,k) for k in SECS))
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
