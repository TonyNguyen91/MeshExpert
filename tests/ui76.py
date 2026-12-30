# Browser test (v1.34.0): Quick cut (Mesh Tools > Modify): box, lasso, brush, line, spline, cut along the view.
# - closed solids stay closed, open meshes are cut without filling; remove / keep / split; depth; one Undo step each
# - the view is locked while drawing: right button pans, views cannot be chosen while an outline is there; locked bodies stay
# Run: python3 ui76.py [path to index.html] [folder for screenshots]
import sys,os,struct,math,tempfile
from playwright.sync_api import sync_playwright
PAGE=sys.argv[1] if len(sys.argv)>1 and sys.argv[1] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[2] if len(sys.argv)>2 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
TMP=tempfile.mkdtemp()
def stl(path,T):
    with open(path,'wb') as f:
        f.write(b'\0'*80+struct.pack('<I',len(T)))
        for t in T: f.write(struct.pack('<12fH',0,0,0,*t[0],*t[1],*t[2],0))
def box(s=20):
    q=[(x*s-s/2,y*s-s/2,z*s-s/2) for z in(0,1) for y in(0,1) for x in(0,1)]
    return [(q[a],q[b],q[c]) for a,b,c in((0,2,3),(0,3,1),(4,5,7),(4,7,6),(0,1,5),(0,5,4),(2,6,7),(2,7,3),(0,4,6),(0,6,2),(1,3,7),(1,7,5))]
stl(TMP+'/box.stl',box()); stl(TMP+'/open.stl',box()[:10])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True); pg=ctx.new_page(); J=pg.evaluate
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.34.0',J("document.getElementById('appVer').textContent")=='v1.34.0')
    pg.click('#rtabs [data-tab=mesh]'); pg.click('#ribbon .mtb[data-pop=qct]')
    ok('Every number has a slider',J("[...document.querySelectorAll('#qctSec input[type=number]')].every(n=>document.getElementById(n.id+'R').type=='range')"))
    ok('Five tools',J("[...document.querySelectorAll('#qctSec .qcm')].map(b=>b.dataset.m).join()")=='rect,lasso,brush,line,spline')
    ok('Dialog fits, no scroll bar inside',J("(()=>{const p=document.getElementById('pop_qct');return p.scrollHeight<=p.clientHeight+1&&p.scrollWidth<=p.clientWidth+1})()"))
    pg.set_input_files('#file',TMP+'/box.stl'); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(400)
    pg.keyboard.press('Shift+Digit5'); pg.wait_for_timeout(200)                       # from the top
    bb=pg.locator('#gl').bounding_box(); X0,Y0=bb['x'],bb['y']
    def at(x,y): q=J("p=>__mrt.project(p)",[x,y,10]); return X0+q[0],Y0+q[1]
    def move(x,y,**k): pg.mouse.move(*at(x,y),**k)
    def drag(P,steps=8,mod=None,button='left'):
        if mod: pg.keyboard.down(mod)
        move(*P[0]); pg.mouse.down(button=button)
        for q in P[1:]: move(*q,steps=steps)
        pg.mouse.up(button=button)
        if mod: pg.keyboard.up(mod)
    def click(x,y,**k): pg.mouse.click(*at(x,y),**k); pg.wait_for_timeout(350)
    def idle(): pg.wait_for_timeout(250); pg.wait_for_function("getComputedStyle(document.getElementById('busy')).display==='none'"); pg.wait_for_timeout(150)
    info=lambda i=0: J("""i=>{const g=__mrt.S.bodies[i].geo,s=__mrt.core.stats(g.positions,g.indices),t=__mrt.core.topology(g.indices,g.positions.length/3);return {v:Math.abs(s.volume),open:t.border,n:g.indices.length/3}}""",i)
    mode=lambda m: pg.click('#qctSec .qcm[data-m=%s]'%m)
    back=lambda: (pg.click('#bUndo'),pg.wait_for_timeout(200))
    op=lambda v: pg.select_option('#qcOp',v)
    def setv(k,v): pg.fill('#'+k,str(v)); pg.dispatch_event('#'+k,'input')
    shot=lambda n: pg.screenshot(path=SHOT+'/'+n) if SHOT else None
    near=lambda a,b,t: abs(a-b)<=t
    R=lambda: J("__mrt.cam().R.join()")
    # ---------- box
    mode('rect'); r0=R(); drag([(-5,-4),(5,4)]); idle(); q=info(); ok('Box: cut on release, straight through, still closed',near(q['v'],6400,25) and q['open']==0,q)
    ok('The view did not turn',R()==r0); back(); ok('One Undo step',info()['n']==12)
    op('in'); drag([(-5,-4),(5,4)]); idle(); q=info(); ok('Keep only the inside',near(q['v'],1600,25) and q['open']==0,q); back()
    op('split'); drag([(-5,-4),(5,4)]); idle(); q=[info(i)['v'] for i in range(J("__mrt.S.bodies.length"))]; ok('Split: two closed bodies',len(q)==2 and near(sum(q),8000,1) and near(min(q),1600,25) and info(0)['open']+info(1)['open']==0,q); back(); op('out')
    setv('qcDep',5); ok('A depth turns Through all off',not pg.is_checked('#qcThru')); drag([(-5,-4),(5,4)]); idle(); q=info(); ok('Pocket 5 mm deep',near(q['v'],7600,10) and q['open']==0,q); back(); pg.check('#qcThru')
    drag([(-15,-15),(15,15)]); idle(); ok('An outline round the whole body cuts nothing',info()['n']==12)
    drag([(12,12),(15,15)]); idle(); ok('Beside the body: nothing',info()['n']==12 and J("document.getElementById('bUndo').disabled")==False)
    # ---------- lasso and brush
    mode('lasso'); drag([(6*math.cos(i*math.pi/20),6*math.sin(i*math.pi/20)) for i in range(40)],steps=2); idle(); q=info(); ok('Lasso: a circle',near(8000-q['v'],math.pi*36*20,40) and q['open']==0,q); back()
    mode('brush'); setv('qcPx',30); drag([(-11,0),(14,0)]); idle(); q=info(); w=J("60*2*__mrt.cam().zoom/document.getElementById('gl').clientHeight"); ok('Brush: a slot as wide as the brush',near(8000-q['v'],w*400,30) and q['open']==0,(q,w*400)); back()
    pg.uncheck('#qcAuto'); drag([(-11,5),(14,5)]); drag([(-11,-5),(14,-5)]); pg.wait_for_timeout(200); ok('Not on release: outlines collect',info()['n']==12 and J("__mrt.qc().items.length")==2); shot('1-brush.png')
    pg.click('#qcBack'); ok('Undo takes the last sweep',J("__mrt.qc().items.length")==1); drag([(-11,-5),(14,-5)]); pg.click('#qcRun'); idle(); q=info(); ok('Cut: both slots',near(8000-q['v'],2*w*400,60) and q['open']==0,q); back(); pg.check('#qcAuto')
    # ---------- line
    mode('line'); click(-3,-14); click(-3,14); move(2,3); pg.wait_for_timeout(100); a=J("__mrt.qc().cur.p.length"); pg.mouse.dblclick(*at(5,14)); pg.wait_for_timeout(200)
    ok('Line: points collect',a==2 and J("__mrt.qc().cur.done")); pg.click('#qcBack'); pg.wait_for_timeout(50)
    while J("__mrt.qc().cur.p.length")>2: pg.click('#qcBack')
    r1=R(); pg.keyboard.press('Shift+Digit1'); pg.wait_for_timeout(200); ok('Another view is refused while something is drawn',R()==r1 and J("__mrt.qc().cur.p.length")==2)
    drag([(0,0),(3,2)],button='right'); pg.wait_for_timeout(150); ok('Right button pans, the outline stays on the body',R()==r1 and J("__mrt.qc().cur.p.length")==2 and near(J("__mrt.qc().scr(0)[0]")+X0,at(-3,-14)[0],1.5))
    pg.keyboard.press('Enter'); idle(); v1=info()['v']; ok('Enter cuts one side off',near(min(v1,8000-v1),7*400,30) and info()['open']==0,v1); back()
    click(-3,-14); click(-3,14); pg.click('#qcFlip'); pg.keyboard.press('Enter'); idle(); v2=info()['v']; ok('Other side',near(v1+v2,8000,60),v2); back()
    click(-5,-5); click(5,-5); click(5,5); click(-5,5); drag([(5,5),(7,7)]); pg.wait_for_timeout(100); click(-5,-5); ok('Click on the first point closes',J("__mrt.qc().cur.closed")); shot('2-line.png'); pg.click('#qcRun'); idle(); q=info(); ok('Closed profile with a moved corner',near(8000-q['v'],120*20,40) and q['open']==0,q); back()
    drag([(-11,2),(14,2)],mod='Shift'); ok('Press and pull: a line in one go',J("__mrt.qc().cur.p.length")==2); pg.keyboard.press('Escape'); ok('Esc clears, then puts the tool away',J("__mrt.qc().cur")is None and J("__mrt.qc().mode")=='line'); pg.keyboard.press('Escape'); ok('Tool off',J("__mrt.qc().mode")is None)
    # ---------- spline, English, other tools
    mode('spline'); op('split'); [click(*q) for q in ((-4,-14),(3,-5),(-3,4),(4,14))]; shot('3-spline.png'); pg.keyboard.press('Enter'); idle(); q=[info(i) for i in range(J("__mrt.S.bodies.length"))]; ok('Spline: two closed bodies',len(q)==2 and near(q[0]['v']+q[1]['v'],8000,1) and min(x['v'] for x in q)>2500 and not q[0]['open']+q[1]['open'],q); shot('4-split.png'); back(); op('out')
    pg.keyboard.press('Shift+Digit7'); pg.wait_for_timeout(200); ok('With nothing drawn another view can be chosen',R()!=r0)
    pg.keyboard.press('Shift+Digit5'); pg.wait_for_timeout(200)
    J("__mrt.S.bodies[0].lock=true"); mode('rect'); drag([(-5,-4),(5,4)]); idle(); ok('Locked body stays',info()['n']==12); J("__mrt.S.bodies[0].lock=false")
    pg.click('#ribbon .mtb[data-pop=scu]'); pg.click('#scuSec .scb[data-b=clay]'); ok('One mouse tool at a time',J("__mrt.qc().mode")is None)
    # ---------- open mesh
    pg.click('#pop_scu .popx'); J("__mrt.S.bodies.length=0"); pg.set_input_files('#file',TMP+'/open.stl'); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(400); pg.keyboard.press('Shift+Digit5'); pg.wait_for_timeout(200)
    n0=info()['open']; mode('rect'); drag([(-5,-4),(5,4)]); idle(); q=info(); bad=J("""()=>{const g=__mrt.S.bodies[0].geo,I=g.indices,P=g.positions,E=new Map();for(let t=0;t<I.length;t+=3)for(let k=0;k<3;k++){const a=I[t+k],b=I[t+(k+1)%3],q=a<b?a+'_'+b:b+'_'+a;E.set(q,(E.get(q)||0)+1)}
        const on=v=>{const x=Math.abs(P[3*v]),y=Math.abs(P[3*v+1]);return (Math.abs(x-5)<.06&&y<4.06)||(Math.abs(y-4)<.06&&x<5.06)};let n=0,o=0;for(const [k,c] of E)if(c!==2){const e=k.split('_').map(Number);if(e.every(on))o++;else if(!e.every(v=>Math.abs(P[3*v]-10)<1e-3))n++}return [o,n]}""")
    ok('Open mesh: cut, hole left open, no cracks',bad[0]>=8 and bad[1]==0,(n0,bad,q)); ok('The app says so','Vá lưới' in pg.inner_text('#qcRes'),pg.inner_text('#qcRes'))
    pg.click('#pop_qct .popx'); ok('Closing the dialog puts the tool away',J("__mrt.qc().mode")is None)
    ok('No page errors',not errs,errs[:3]); b.close()
print('FAILED' if fails else 'all passed',fails); sys.exit(1 if fails else 0)
