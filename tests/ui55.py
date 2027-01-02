# Browser test (v1.35.0): Mesh Tools tab beside Home.
# - Decimate, Dynamesh, Segment tool and Mesh -> STEP are hidden on Home and shown on the Mesh Tools tab
# - v1.18.1: each ribbon button opens its tool as a floating dialog (drag by the title, place remembered)
# - the tab is remembered after a reload; its name follows the language
# Run: python3 ui55.py [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
PAGE=sys.argv[1] if len(sys.argv)>1 and sys.argv[1] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else ''));  fails+= (not c); sys.stdout.flush()
SECS=['decSec','dynSec','smoSec','segSec','m2sSec']
VIS="(k=>!!document.getElementById(k).offsetParent)"
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1920,'height':1000},offline=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.35.0',pg.evaluate("document.getElementById('appVer').textContent")=='v1.35.0')
    tabs=pg.evaluate("[...document.querySelectorAll('#rtabs .rtab')].map(b=>b.dataset.tab)")
    ok('Mesh tab right after Home',tabs[:2]==['home','mesh'],tabs)
    ok('Tools are not in the left panel',pg.evaluate("['decSec','dynSec','segSec','m2sSec'].every(k=>!document.getElementById('leftScroll').contains(document.getElementById(k)))"))
    ok('Home: no mesh dialog shown',all(not pg.evaluate(VIS,k) for k in SECS))
    pg.click('#rtabs [data-tab=mesh]'); pg.wait_for_timeout(200)
    ok('Mesh tab on',pg.evaluate("document.querySelector('#rtabs [data-tab=mesh]').classList.contains('on')&&document.querySelector('#ribbon .rpage[data-page=mesh]').classList.contains('on')"))
    ok('Ten ribbon buttons',pg.evaluate("[...document.querySelectorAll('#ribbon .rpage[data-page=mesh] .mtb')].map(b=>b.dataset.pop).join()")=='dec,dyn,smo,msel,scu,qct,ext,seg,m2s,s2m')
    ok('Dialogs closed until a button is pressed',all(not pg.evaluate(VIS,k) for k in SECS))
    pg.click('#ribbon .mtb[data-pop=m2s]'); pg.wait_for_timeout(200)
    ok('Button opens its dialog over the 3D view',pg.evaluate(VIS,'m2sSec') and pg.evaluate("document.getElementById('pop_m2s').parentNode.id=='main'"))
    ok('Button lit while open',pg.evaluate("document.querySelector('.mtb[data-pop=m2s]').classList.contains('on')"))
    pg.click('#ribbon .mtb[data-pop=dec]'); pg.wait_for_timeout(200)
    ok('Two dialogs open, last on top',pg.evaluate(VIS,'decSec') and pg.evaluate("+getComputedStyle(pop_dec).zIndex>+getComputedStyle(pop_m2s).zIndex"))
    hd=pg.locator('#pop_dec .pophd b').bounding_box(); x0=pg.evaluate("pop_dec.offsetLeft")
    pg.mouse.move(hd['x']+5,hd['y']+5); pg.mouse.down(); pg.mouse.move(hd['x']+305,hd['y']+105,steps=5); pg.mouse.up()
    ok('Dialog dragged by its title',abs(pg.evaluate("pop_dec.offsetLeft")-x0-300)<3)
    pg.click('#pop_dec .popx'); pg.wait_for_timeout(100)
    ok('X closes the dialog',not pg.evaluate(VIS,'decSec') and not pg.evaluate("document.querySelector('.mtb[data-pop=dec]').classList.contains('on')"))
    ok('Ribbon fits at 1920 px',pg.evaluate("(()=>{const p=document.querySelector('#ribbon .rpage.on');return p.scrollWidth<=p.clientWidth+1})()"))
    pg.click('#bEn'); pg.wait_for_timeout(100)
    ok('Tab name in English',pg.inner_text('#rtabs [data-tab=mesh]').strip()=='Mesh Tools')
    pg.click('#bVi'); pg.wait_for_timeout(100)
    ok('Tab name in Vietnamese',pg.inner_text('#rtabs [data-tab=mesh]').strip()=='Xử lý Mesh')
    pg.click('#rtabs [data-tab=home]'); pg.wait_for_timeout(100)
    ok('Home hides the open dialog',not pg.evaluate(VIS,'m2sSec'))
    pg.click('#rtabs [data-tab=mesh]'); pg.wait_for_timeout(100)
    ok('Back on the Mesh tab: the dialog is there again',pg.evaluate(VIS,'m2sSec'))
    pg.reload(); pg.wait_for_timeout(500)
    ok('Mesh tab kept after reload',pg.evaluate("document.body.classList.contains('tabMesh')"))
    pg.click('#ribbon .mtb[data-pop=dec]'); pg.wait_for_timeout(100)
    ok('Dragged place remembered',abs(pg.evaluate("pop_dec.offsetLeft")-x0-300)<3)
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
