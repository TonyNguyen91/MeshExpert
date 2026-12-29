# Browser test (v1.29.0): Revert HS (Home > Display: hidden <-> shown bodies) and the sheet icon of the 3D body list
# (body left out of the Drawing, every sheet).
# Run: python3 ui68.py <fixtures folder> [path to index.html] [folder for pictures]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SH=sys.argv[3] if len(sys.argv)>3 else None; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else ''));  fails+= (not c); sys.stdout.flush()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1920,'height':1000},offline=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('dialog',lambda d: d.accept())
    J=lambda e: pg.evaluate(e)
    def shot(n):
        if SH: pg.screenshot(path=os.path.join(SH,n))
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.29.0',J("document.getElementById('appVer').textContent")=='v1.29.0')
    ok('Revert HS sits in the Display group of Home',J("(()=>{const g=document.getElementById('bRevHS').closest('.rgrp');return !!g.querySelector('#cInfo')&&g.querySelector('.rtitle').dataset.en})()")=='Display')
    ok('No ribbon group folded at 1920 px',J("document.querySelectorAll('#ribbon .rgrp.ic,#ribbon .rgrp.ib').length")==0,J("document.getElementById('ribbon').className"))
    J("document.getElementById('bRevHS').click()"); ok('No bodies: nothing happens',J("__mrt.S.bodies.length")==0)
    pg.set_input_files('#file',[S+'/steps.stl',S+'/boss.stl',S+'/cyl.stl']); pg.wait_for_function("__mrt.S.bodies.length==3"); pg.wait_for_timeout(500)
    vis=lambda: J("__mrt.S.bodies.map(b=>b.visible)"); nod=lambda: J("__mrt.S.bodies.map(b=>!!b.noDrw)")
    row=lambda i: pg.locator('#bodyList .brow:not(.hd)').nth(i)
    # ---- Revert HS
    row(0).locator('input').nth(1).click(); pg.wait_for_timeout(200)
    J("(()=>{const s=__mrt.S;s.sel.clear();s.sel.add(s.bodies[1])})()")
    v0=vis(); shot('truoc.png')
    pg.click('#bRevHS'); pg.wait_for_timeout(300)
    ok('Hidden <-> shown',v0==[False,True,True] and vis()==[True,False,False],vis())
    ok('Hidden bodies are unticked',J("__mrt.S.sel.size")==0)
    ok('Eye boxes of the list follow',J("[...document.querySelectorAll('#bodyList .brow:not(.hd)')].map(r=>r.querySelectorAll('input')[1].checked)")==[True,False,False])
    shot('sau.png')
    pg.click('#bRevHS'); pg.wait_for_timeout(200); ok('Again = back as it was',vis()==v0)
    pg.click('#bUndo'); pg.wait_for_timeout(200); ok('Undo',vis()==[True,False,False]); pg.click('#bUndo'); pg.wait_for_timeout(200); ok('Undo twice',vis()==v0)
    row(0).locator('input').nth(1).click(); pg.wait_for_timeout(200)
    # ---- sheet icon
    ok('A sheet icon on every row, all on',pg.locator('#bodyList .brow:not(.hd) .drwI').count()==3 and pg.locator('#bodyList .drwI.off').count()==0)
    tk=J("__mrt.S.sel.size"); row(1).locator('.drwI').click(); pg.wait_for_timeout(200)
    ok('Click: out of the Drawing, still shown in 3D, tick unchanged',nod()==[False,True,False] and vis()==[True]*3 and pg.locator('#bodyList .drwI.off').count()==1 and J("__mrt.S.sel.size")==tk,nod())
    pg.click('#bUndo'); pg.wait_for_timeout(200); ok('Undo',nod()==[False]*3); pg.click('#bRedo'); pg.wait_for_timeout(200); ok('Redo',nod()==[False,True,False])
    shot('icon-3d.png')
    parts=lambda: J("(()=>{const h=[...document.querySelectorAll('#dwsTree .dwsNode.body')];return h.map(n=>!n.classList.contains('hid'))})()")
    px=lambda: J("(()=>{const c=document.getElementById('v6Prev');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0;for(let i=0;i<d.length;i+=4)h=(h*31+d[i]+d[i+1]*3+d[i+2]*7)>>>0;return h})()")
    def opn(): pg.click('#b_dws'); pg.wait_for_function("(__mrt.v6().nprev||0)>=1",timeout=60000); pg.wait_for_timeout(3500)
    opn(); n=J("__mrt.dw().doc.sheets.length"); shot('drawing.png')
    seen=[]
    for i in range(n):
        J("document.querySelectorAll('#dwsTabsS .dwsTab')[%d].click()"%i); pg.wait_for_timeout(2500); seen.append(parts())
    ok('Left out of every sheet',n>=2 and seen==[[True,False,True]]*n,seen)
    a=px()
    # eye of the tree: back in this sheet only
    pg.locator('#dwsTree .dwsNode.body').nth(1).locator('.eye').click(); pg.wait_for_timeout(3000)
    ok('Tree eye brings it back in this sheet',parts()==[True]*3 and nod()==[False]*3 and px()!=a,parts())
    J("document.querySelectorAll('#dwsTabsS .dwsTab')[0].click()"); pg.wait_for_timeout(2500)
    ok('The other sheet still does not show it',parts()==[True,False,True],parts())
    pg.locator('#dwsTree .dwsNode.body').nth(1).locator('.eye').click(); pg.wait_for_timeout(2500)
    ok('Its own eye shows it there',parts()==[True]*3)
    a=px()
    pg.click('#dwsBack'); pg.wait_for_timeout(500)
    row(0).locator('.drwI').click(); pg.wait_for_timeout(200)
    opn(); ok('Switched off in 3D after the drawing was made: gone from it',parts()==[False,True,True] and px()!=a,parts())
    shot('drawing2.png')
    # Create Drawing Sheet from a body that is switched off: shown in the new sheet only
    J("(()=>{const s=__mrt.S;s.sel.clear();s.sel.add(s.bodies[0])})()"); pg.click('#dwsBack'); pg.wait_for_timeout(400)
    row(0).click(button='right'); pg.wait_for_timeout(200); pg.get_by_text('Create Drawing Sheet').or_(pg.get_by_text('Tạo Drawing Sheet')).first.click(); pg.wait_for_timeout(3000)
    ok('Create Drawing Sheet shows the picked body',parts()==[True,False,False] and nod()==[False]*3,parts())
    J("document.querySelectorAll('#dwsTabsS .dwsTab')[0].click()"); pg.wait_for_timeout(2500)
    ok('The first sheet stays as it was',parts()==[False,True,True],parts())
    pg.click('#dwsBack'); pg.wait_for_timeout(400); row(2).locator('.drwI').click(); pg.wait_for_timeout(200); want=nod()
    J("__mrt.sesRoundTrip()"); pg.wait_for_timeout(2500)
    ok('Kept through session save / open',want==[False,False,True] and nod()==want,nod())
    ok('No page errors',not errs,errs)
    b.close()
print('ALL OK' if not fails else 'FAILS %d'%fails)
sys.exit(1 if fails else 0)
