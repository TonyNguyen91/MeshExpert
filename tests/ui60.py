# Browser test (v1.24.3): error message in a floating box that can be closed, not on the ribbon.
# Run: python3 ui60.py <fixtures folder> [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else ''));  fails+= (not c); sys.stdout.flush()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1910,'height':950},offline=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    J=lambda e: pg.evaluate(e)
    bad=lambda: pg.set_input_files('#file',[{'name':'bad.stl','mimeType':'model/stl','buffer':b'not a mesh'}])
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.24.3',pg.inner_text('#appVer')=='v1.24.3')
    pg.set_input_files('#file',[S+'/block.stl']); pg.wait_for_function("__mrt.S.bodies.length==1")
    top=lambda: J("(()=>{const r=document.getElementById('top').getBoundingClientRect(),q=id=>{const a=document.getElementById(id).getBoundingClientRect();return [a.x,a.y]};return [r.height,q('bVi'),q('bEn'),q('bSet')]})()")
    ok('No box without an error',not pg.is_visible('#errBox'))
    pg.click('#bEn'); t0=top()
    bad(); pg.wait_for_selector('#errBox',state='visible')
    ok('Error text in the box',pg.inner_text('#msg').startswith('Error: '),pg.inner_text('#msg'))
    J("document.getElementById('msg').textContent='Error: A mesh is not a valid closed solid (open edges, or edges shared by more than 2 faces). Repair it first and try again.'")
    ok('Ribbon does not move',top()==t0,(t0,top()))
    ok('Box is below the ribbon',J("document.getElementById('errBox').getBoundingClientRect().top>document.getElementById('top').getBoundingClientRect().bottom && !document.getElementById('top').contains(document.getElementById('msg'))"))
    pg.screenshot(path='/tmp/ui60_3d.png')
    pg.click('#errX'); ok('X closes it',not pg.is_visible('#errBox') and pg.inner_text('#msg')=='')
    bad(); pg.wait_for_selector('#errBox',state='visible'); ok('Shown again on the next error',True)
    pg.click('#b_dws'); pg.wait_for_timeout(2500)
    ok('Visible and closable over the Drawing',J("(()=>{const r=document.getElementById('errX').getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2).id=='errX'})()"))
    pg.screenshot(path='/tmp/ui60_dw.png')
    pg.click('#errX'); ok('Closed in the Drawing',not pg.is_visible('#errBox'))
    ok('No page errors',not errs,errs)
print('FAILS',fails)
