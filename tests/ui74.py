# Browser test (v1.34.0): padlock of the 3D body list (b.lock): a locked body is neither moved nor edited.
# Run: python3 ui74.py <fixtures folder> [path to index.html] [folder for pictures]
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
    def idle(ms=300): pg.wait_for_timeout(150); pg.wait_for_function("getComputedStyle(document.getElementById('busy')).display=='none'",timeout=90000); pg.wait_for_timeout(ms)
    def tick(*i): J("(l=>{const s=__mrt.S;document.getElementById('bSelNone').click();const r=document.querySelectorAll('#bodyList .brow:not(.hd)');})()"); [row(k).locator('input').nth(0).click() for k in i]
    row=lambda i: pg.locator('#bodyList .brow:not(.hd)').nth(i)
    click=lambda i: J("document.getElementById('%s').click()"%i)
    pg.goto('file://'+os.path.abspath(PAGE))
    J("(()=>{const g=new WeakMap();let n=0;window.__st=()=>__mrt.S.bodies.map(b=>{if(!g.has(b.geo))g.set(b.geo,++n);return b.uid+'|'+g.get(b.geo)+'|'+b.matrix.map(v=>v.toFixed(5)).join()})})()")
    st=lambda: J("__st()"); lk=lambda: J("__mrt.S.bodies.map(b=>!!b.lock)"); msg=lambda: J("document.getElementById('status').textContent")
    ok('Version 1.34.0',J("document.getElementById('appVer').textContent")=='v1.34.0')
    pg.set_input_files('#file',[S+'/steps.stl',S+'/boss.stl',S+'/stp_part.step']); pg.wait_for_function("__mrt.S.bodies.length==3",timeout=90000); idle()
    ok('A padlock on every row, all open',pg.locator('#bodyList button.lckI').count()==3 and pg.locator('#bodyList button.lckI.on').count()==0)
    ok('It stands right before the name',J("[...document.querySelectorAll('#bodyList .brow')].every(r=>{const l=r.querySelector('.lckI');return l.nextElementSibling.matches('.nm,.rzc')})"))
    n0=J("__mrt.S.sel.size")
    row(0).locator('.lckI').click(); row(2).locator('.lckI').click(); pg.wait_for_timeout(200)
    ok('Click locks mesh and B-rep, ticks unchanged',lk()==[True,False,True] and J("__mrt.S.sel.size")==n0 and pg.locator('#bodyList button.lckI.on').count()==2,lk())
    click('bUndo'); ok('Undo',lk()==[True,False,False]); click('bRedo'); ok('Redo',lk()==[True,False,True])
    # ---- every command, on the locked bodies alone: nothing changes, no Undo step
    A=st(); und=lambda: J("document.getElementById('bUndo').disabled")
    J("document.getElementById('mvX').value=10;document.getElementById('rotA').value=30;document.getElementById('scX').value=2")
    def none(name,fn,sel=(0,2)):
        tick(*sel); fn(); idle(150); ok('Locked: '+name,st()==A,'' if st()==A else [x for x in st() if x not in A][:1]); J("document.getElementById('odNo')&&__mrt.S.od&&document.getElementById('odNo').click()")
    for i,nm in [('bMove','Move'),('bRot','Rotate'),('bScale','Scale'),('bHome','Back to import position'),('bDel','Delete'),('bApply','Decimate'),('smRun','Smooth'),('dynRun','Dynamesh'),('bFill','Fill holes'),('bSplit','Split'),('bJoin','Merge'),('bOrig','Back to original')]:
        if not J("!!document.getElementById('%s')"%i): ok('Button '+i,False); continue
        none(nm,lambda: click(i))
    none('Delete key',lambda: pg.keyboard.press('Delete'))
    def boo(): click('b_boolean') if J("!!document.getElementById('b_boolean')") else None; idle(600); click('odOk')
    none('Boolean',boo,(0,1)); 
    def mir(): click('b_mirror'); J("(()=>{const k=document.getElementById('mirKeep');k.checked=false})()"); click('mirOk')
    none('Mirror without Keep',mir)
    # ---- handle: shown only when something can move
    tick(0); pg.keyboard.press('Escape'); J("document.querySelector('[data-tool=move]').click()"); pg.wait_for_timeout(300)
    ok('No handle on a locked body, and it says why','steps' in msg() and not J("__mrt.S.giz"),msg())
    # ---- mixed: only the free one moves
    tick(0,1,2); J("document.querySelector('[data-tool=move]').click()"); pg.wait_for_timeout(300); ok('Mixed: handle is there',bool(J("__mrt.S.giz&&__mrt.S.giz.p")))
    if SH: shot('khoa-body.png')
    g=J("(()=>{const g=__mrt.S.giz,r=document.getElementById('gl').getBoundingClientRect();return [g.p[0]+r.left,g.p[1]+r.top]})()")
    pg.mouse.move(g[0],g[1]); pg.mouse.down(); pg.mouse.move(g[0]+60,g[1]+30,steps=5); pg.mouse.up(); idle()
    B=st(); ok('Dragging the handle moves only the free body',B[0]==A[0] and B[2]==A[2] and B[1]!=A[1])
    click('bUndo'); ok('Undo of the drag',st()==A)
    click('bMove'); idle(100); B=st(); ok('Move button too',B[0]==A[0] and B[2]==A[2] and B[1]!=A[1],msg()); click('bUndo')
    click('bDel'); idle(100); ok('Delete leaves the locked ones',[x.split('|')[0] for x in st()]==[A[0].split('|')[0],A[2].split('|')[0]]); click('bUndo'); ok('Undo',st()==A)
    J("__mrt.S.tool!='select'&&document.querySelector('[data-tool=select]').click()")
    # ---- explode: the locked bodies stay
    J("(()=>{const e=document.getElementById('expl');e.value=100;e.dispatchEvent(new Event('input'))})()"); of=J("__mrt.S.bodies.map(b=>Math.hypot(...b.off)>1e-6)")
    ok('Explode: locked stay',of==[False,True,False],of); J("(()=>{const e=document.getElementById('expl');e.value=0;e.dispatchEvent(new Event('input'))})()")
    # ---- still allowed: hide, duplicate (the copy is free)
    tick(0); click('bDup'); idle(); ok('Duplicate works, the copy is not locked',lk()==[True,False,True,False],lk()); click('bUndo'); J("document.querySelector('[data-tool=select]').click()")
    row(0).locator('input').nth(1).click(); ok('Hide still works',J("__mrt.S.bodies[0].visible")==False); row(0).locator('input').nth(1).click()
    # ---- brush
    tick(); pg.click('#rtabs [data-tab=mesh]'); pg.click('#ribbon .mtb[data-pop=scu]'); J("document.querySelector('#scuSec .scb[data-b=standard]').click()"); idle()
    J("()=>{const s=__mrt.S;s.bodies[1].visible=s.bodies[2].visible=false}"); click('bFit'); pg.wait_for_timeout(300)
    q=J("(()=>{const g=__mrt.S.bodies[0].geo,c=document.getElementById('gl').getBoundingClientRect(),p=__mrt.project([0,1,2].map(k=>(g.min[k]+g.max[k])/2));return [c.left+p[0],c.top+p[1]]})()")
    def stroke(): pg.mouse.move(*q); pg.mouse.down(); pg.mouse.move(q[0]+20,q[1]+5,steps=4); pg.mouse.up(); idle()
    stroke(); ok('Sculpt brush does not touch it, and says so',st()==A and 'steps' in msg(),msg())
    row(0).locator('.lckI').click(); stroke(); ok('Unlocked: the same stroke does',st()[0]!=A[0]); click('bUndo'); click('bUndo'); ok('Undo locks it again',st()==A and lk()==[True,False,True])
    J("()=>{const s=__mrt.S;s.bodies[1].visible=s.bodies[2].visible=true}")
    pg.keyboard.press('Escape'); pg.click('#rtabs [data-tab=home]')
    # ---- menu: several at once; then unlocked bodies can be edited again
    tick(0,1,2); row(1).click(button='right'); pg.wait_for_timeout(200); shot('menu.png'); pg.get_by_text('Khóa body tick').click(); ok('Menu locks all ticked',lk()==[True]*3,lk())
    row(1).click(button='right'); pg.get_by_text('Mở khóa body tick').click(); ok('Menu unlocks all ticked',lk()==[False]*3,lk())
    click('bMove'); idle(100); B=st(); ok('Unlocked: everything moves',all(x!=y for x,y in zip(A,B))); click('bUndo')
    # the same commands do change unlocked bodies (so the checks above mean something)
    def some(name,fn,sel=(0,)):
        tick(*sel); fn(); idle(150); ok('Unlocked: '+name,st()!=A); click('bUndo'); pg.wait_for_timeout(100)
        if st()!=A: ok('Undo of '+name,False)
    for i,nm,sel in [('bRot','Rotate',(0,2)),('bScale','Scale',(0,2)),('bDel','Delete',(0,2)),('dynRun','Dynamesh',(0,)),('bJoin','Merge',(0,1))]: some(nm,lambda: click(i),sel)
    some('Boolean',boo,(0,1)); some('Mirror without Keep',mir)
    row(0).locator('.lckI').click(); J("__mrt.sesRoundTrip()"); pg.wait_for_timeout(2000); ok('Kept through session save / open',lk()==[True,False,False],lk())
    pg.click('#bEn') if pg.is_visible('#bEn') else J("document.getElementById('bEn').click()"); ok('English tooltip','Locked' in row(0).locator('.lckI').get_attribute('title'))
    ok('No page errors',not errs,errs)
    b.close()
print('ALL OK' if not fails else 'FAILS %d'%fails)
sys.exit(1 if fails else 0)
