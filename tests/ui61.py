# Browser test (v1.25.0): Settings > About > Licences, and names from files shown as text (never run as markup).
# Run: python3 ui61.py <fixtures folder> [path to index.html]   (SHOT=<png> saves a picture)
import sys,os,json
from playwright.sync_api import sync_playwright
S=sys.argv[1]; HERE=os.path.dirname(os.path.abspath(__file__)); PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(HERE,'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
LIC=json.load(open(os.path.join(HERE,'..','src','licenses.json'),encoding='utf8')); N=len(LIC['items'])
BAD='<img src=x onerror="window.__xss=1">'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_context(viewport={'width':1500,'height':900},offline=True,accept_downloads=True).new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE)); pg.wait_for_timeout(300)
    ok('Version 1.25.0',pg.inner_text('#appVer')=='v1.25.0')
    pg.click('#bSet'); pg.click('#setTabs [data-k=about]')
    ok('Settings has an About tab, it fits',pg.is_visible('#licOpen') and pg.inner_text('#abVer')=='v1.25.0' and pg.evaluate("setdlg.scrollWidth<=setdlg.clientWidth+1"))
    pg.click('#licOpen')
    ok('Every component is listed',pg.locator('.licIt').count()==N+1,pg.locator('.licIt').count())
    miss=[]
    for i,it in enumerate(LIC['items']):
        pg.evaluate("i=>document.querySelector('.licIt[data-i=\"'+i+'\"]').click()",i+1); t=pg.evaluate("licTxt.textContent")
        if it['n'] not in t or not it['t'] or any(LIC['texts'][k] not in t for k in it['t']): miss.append(it['n'])
    ok('Each one shows its full licence text',not miss,miss)
    pg.fill('#licFind','manifold'); ok('Search',pg.locator('.licIt').count()==5,pg.locator('.licIt').count())
    pg.click('.licIt >> nth=0'); pg.fill('#licFs','16'); pg.dispatch_event('#licFs','input')
    ok('Text size slider',pg.evaluate("getComputedStyle(licTxt).fontSize")=='16px')
    pg.fill('#licFind','')
    if os.environ.get('SHOT'): pg.screenshot(path=os.environ['SHOT'])
    with pg.expect_download() as d: pg.click('#licSave')
    t=open(d.value.path(),encoding='utf8').read(); ok('Save .txt holds every text',all(x in t for x in LIC['texts']),len(t))
    pg.keyboard.press('Escape'); ok('Esc closes it',not pg.is_visible('#licdlg'))
    pg.reload(); pg.wait_for_timeout(300); ok('Text size kept',pg.input_value('#licFs')=='16')
    # names with markup in them
    pg.set_input_files('#file',[os.path.join(S,'block.stl'),os.path.join(S,'cyl.stl')]); pg.wait_for_function("__mrt.S.bodies.length==2")
    pg.evaluate("n=>{const S=__mrt.S;S.bodies[0].name=n;S.bodies[1].name=n+'2';S.sel.clear();S.bodies.forEach(b=>S.sel.add(b))}",BAD)
    pg.evaluate("bJoin.click()"); pg.wait_for_timeout(500)
    ok('Merged name shown as text',BAD in pg.evaluate("splitRes.textContent") and pg.evaluate("splitRes.querySelectorAll('img').length")==0)
    ok('Nothing in a name was run',pg.evaluate("window.__xss")is None)
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
