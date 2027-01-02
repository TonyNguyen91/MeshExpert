# Browser test (v1.8.0): the SLA control panel is its own environment (like the drawing workspace): closing it brings
# the model back as it was, opening it again brings the plate back with its supports; kept in the session file too.
# Run: python3 ui43.py <fixtures folder> [path to index.html]
import sys,os,json
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True); pg=ctx.new_page()
    pg.add_init_script('delete window.showDirectoryPicker')
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('dialog',lambda d: d.accept())
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.35.0',pg.evaluate("document.getElementById('appVer').textContent")=='v1.35.0')
    pg.set_input_files('#file',[S+'/steps.stl',S+'/boss.stl',S+'/cshape.stl']); pg.wait_for_function("__mrt.S.bodies.length==3"); pg.wait_for_timeout(300)
    M="JSON.stringify(__mrt.S.bodies.filter(b=>!/^SLA_/.test(b.name)).map(b=>b.matrix.map(v=>+v.toFixed(5))))"
    N="JSON.stringify(__mrt.S.bodies.map(b=>b.name).sort())"
    T="__mrt.S.bodies.filter(b=>/^SLA_sup_/.test(b.name)).reduce((s,b)=>s+b.geo.indices.length,0)"
    U="document.getElementById('bUndo').disabled"
    m0=pg.evaluate(M); c0=pg.evaluate("JSON.stringify(__mrt.cam().R)"); u0=pg.evaluate(U)
    # first visit: lay out, supports
    pg.click('.popb[data-pop=sla]'); pg.wait_for_timeout(300)
    ok('SLA environment: badge on, body class set',pg.evaluate("document.body.classList.contains('sla-on')"))
    pg.click('.slaTabs [data-t=plate]'); pg.evaluate("__mrt.S.bodies.forEach(b=>__mrt.S.sel.add(b))"); pg.click('#slaGo'); pg.wait_for_timeout(1500)
    pg.evaluate("__mrt.S.sel.clear(); __mrt.S.bodies.filter(b=>!/^SLA_/.test(b.name)).forEach(b=>__mrt.S.sel.add(b))")
    pg.click('.slaTabs [data-t=sup]'); pg.click('#supGo'); pg.wait_for_function("/cột|support cho/.test(slaRes.textContent)",timeout=60000); pg.wait_for_timeout(300)
    ms=pg.evaluate(M); ns=pg.evaluate(N); ts=pg.evaluate(T); cs=pg.evaluate("JSON.stringify(__mrt.cam().R)")
    ok('On the plate: guard blocks and a support body per part',len(json.loads(ns))==8 and ts>0,ns)
    pg.click('.slaTabs [data-t=plate]'); pg.fill('#slaTilt','33')
    # leave
    pg.click('#pop_sla .popx'); pg.wait_for_timeout(300)
    ok('Leaving: the model exactly as before (positions, bodies, undo, view)',pg.evaluate(M)==m0 and pg.evaluate("__mrt.S.bodies.length")==3 and pg.evaluate(U)==u0 and pg.evaluate("JSON.stringify(__mrt.cam().R)")==c0,[pg.evaluate(M)==m0,pg.evaluate("__mrt.S.bodies.length"),pg.evaluate(U),pg.evaluate("JSON.stringify(__mrt.cam().R)")==c0])
    ok('Leaving: badge off, tools usable again',not pg.evaluate("document.body.classList.contains('sla-on')") and pg.evaluate("getComputedStyle(document.getElementById('bExtrude').closest('.rgrp')).pointerEvents")!='none')
    pg.fill('#slaW','450') if False else None
    # come back
    pg.click('.popb[data-pop=sla]'); pg.wait_for_timeout(400)
    ok('Back in: parts where they were on the plate',pg.evaluate(M)==ms,'')
    ok('Back in: supports and guard blocks still there',pg.evaluate(N)==ns and pg.evaluate(T)==ts)
    ok('Back in: the SLA view and plate size come back',pg.evaluate("JSON.stringify(__mrt.cam().R)")==cs and pg.evaluate("slaTilt.value")=='33')
    ok('Back in: the SLA undo history comes back',not pg.evaluate(U))
    pg.click('#bUndo'); pg.wait_for_timeout(300)
    ok('Undo inside SLA: the supports go',pg.evaluate(T)==0)
    pg.click('#bRedo'); pg.wait_for_timeout(300)
    ok('Redo: the supports are back',pg.evaluate(T)==ts)
    pg.click('#pop_sla .popx'); pg.wait_for_timeout(300)
    # the model changes while the SLA environment is put aside
    pg.evaluate("(()=>{const b=__mrt.S.bodies.find(b=>b.name=='cshape'); const g=b.geo; __mrt.setGeo(b,new Float32Array(g.positions),new Uint32Array(g.indices));})()")
    pg.click('.popb[data-pop=sla]'); pg.wait_for_timeout(400)
    names=json.loads(pg.evaluate(N))
    ok('A changed part keeps its place but loses its supports',pg.evaluate(M)==ms and 'SLA_sup_cshape' not in names and 'SLA_sup_boss' in names and 'support' in pg.evaluate("slaRes.textContent"),names)
    ok('Undo history of the SLA environment dropped after the model changed',pg.evaluate(U))
    # the session file keeps both environments (saved while the SLA environment is open)
    ms2=pg.evaluate(M); ns2=pg.evaluate(N); ts2=pg.evaluate(T)
    pg.click('.slaTabs [data-t=sup]'); pg.click('#supGo'); pg.wait_for_timeout(2500); ts2=pg.evaluate(T); ns2=pg.evaluate(N)
    n=pg.evaluate("__mrt.sesRoundTrip()"); pg.wait_for_timeout(500)
    ok('Session saved and loaded: model positions as before the SLA environment',pg.evaluate(M)==m0 and pg.evaluate("__mrt.S.bodies.length")==3 and not pg.evaluate("document.body.classList.contains('sla-on')"),n)
    pg.click('.popb[data-pop=sla]'); pg.wait_for_timeout(500)
    ok('Session: the SLA environment comes back with its supports',pg.evaluate(M)==ms2 and pg.evaluate(N)==ns2 and pg.evaluate(T)==ts2,(json.loads(pg.evaluate(N))))
    # supports loaded from the session still export to SLC (walls rebuilt from the slabs)
    pg.click('.slaTabs [data-t=slc]')
    with pg.expect_download() as d: pg.click('#slcGo')
    ok('SLC export after loading the session',d.value.suggested_filename=='sla_plate_slc.zip' and 'file support' in pg.evaluate("slaRes.textContent"),pg.evaluate("slaRes.textContent"))
    pg.click('#pop_sla .popx'); pg.wait_for_timeout(300)
    pg.click('#bClear') if pg.evaluate("!!document.getElementById('bClear')") else None
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
