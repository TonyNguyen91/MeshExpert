# Browser test (v1.9.0): Segment tool on the left panel (below Decimate). Auto Segment splits a scan-like part into
# regions (planes, cylinders, cone, spheres), the hand tools (pick, merge, separate, split by a line, enlarge, shrink,
# dissolve, kind, resegment, undo) change them, Create surfaces makes open surface bodies in the body list.
# Run: python3 ui46.py <fixtures folder> [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c)
REGS="__mrt.S.seg.regs.length"
def sel(pg,rs):
    for i,r in enumerate(rs): pg.click('#segList .segrow[data-r="%d"]'%r,modifiers=(['Shift'] if i else []))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.18.0',pg.evaluate("document.getElementById('appVer').textContent")=='v1.18.0')
    ok('Segment section below Decimate and Dynamesh',pg.evaluate("(()=>{const s=[...document.querySelectorAll('#leftScroll > .sec')]; const i=s.findIndex(x=>x.contains(document.getElementById('bApply'))); return s[i+1]&&s[i+1].id=='dynSec'&&s[i+2]&&s[i+2].id=='segSec'})()"))
    pg.click('#rtabs [data-tab=mesh]')   # Decimate / Dynamesh / Segment / Mesh -> STEP live on the Mesh tab (v1.18.0)
    ok('Sliders with number boxes',pg.evaluate("['segSens','segRough','segMin','segBrush'].every(k=>document.getElementById(k+'R').type=='range'&&document.getElementById(k).type=='number')"))
    ok('Tools disabled before segmenting',pg.evaluate("segMerge.disabled&&segMake.disabled"))
    pg.set_input_files('#file',[S+'/seg_part.stl']); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(300)
    pg.evaluate("__mrt.S.sel.add(__mrt.S.bodies[0])")
    pg.click('#segAuto'); pg.wait_for_function(REGS+">0",timeout=120000); pg.wait_for_timeout(200)
    n=pg.evaluate(REGS); types=pg.evaluate("(()=>{const c={};__mrt.S.seg.regs.forEach(g=>c[g.type]=(c[g.type]||0)+1);return c})()")
    ok('Auto Segment: about 30 regions',22<=n<=45,(n,types))
    ok('Kinds found: plane, cylinder, cone, sphere',all(types.get(k,0)>0 for k in ['plane','cyl','cone','sphere']),types)
    ok('Six big faces are planes',pg.evaluate("__mrt.S.seg.regs.filter(g=>g.type=='plane'&&g.tris>300).length>=6"))
    ok('Hole R6 and boss R5 found',pg.evaluate("['6','5'].every(r=>__mrt.S.seg.regs.some(g=>g.type=='cyl'&&Math.abs(g.fit.r-+r)<0.3))"))
    ok('Region list filled, select mode on',pg.evaluate("segList.children.length==__mrt.S.seg.regs.length && segPick.classList.contains('on')"))
    pg.screenshot(path='/tmp/seg1.png')
    # pick in the list, merge two, undo
    pg.click('#segList .segrow[data-r="0"]'); pg.click('#segList .segrow[data-r="1"]',modifiers=['Shift'])
    ok('Two selected',pg.evaluate("__mrt.S.seg.sel.size")==2)
    pg.click('#segMerge'); pg.wait_for_timeout(100)
    ok('Merge: one region less, it is freeform (two planes)',pg.evaluate(REGS)==n-1 and pg.evaluate("__mrt.S.seg.regs[[...__mrt.S.seg.sel][0]].type")=='free',pg.evaluate("__mrt.S.seg.regs[[...__mrt.S.seg.sel][0]].type"))
    pg.click('#segUndo'); pg.wait_for_timeout(100)
    ok('Undo brings it back',pg.evaluate(REGS)==n)
    # select the big top plane by clicking the view
    pg.click('#segList .segrow[data-r="0"]')
    big=pg.evaluate("__mrt.S.seg.regs[0].tris")
    pg.click('#segGrow'); g1=pg.evaluate("__mrt.S.seg.regs[0].tris")
    ok('Enlarge adds a row of triangles',g1>big,(big,g1))
    pg.click('#segShrink'); pg.click('#segShrink'); g2=pg.evaluate("__mrt.S.seg.regs[0].tris")
    ok('Shrink takes rows away',g2<g1,(g1,g2))
    pg.click('#segUndo'); pg.click('#segUndo'); pg.click('#segUndo')
    ok('Undo x3: back to the auto result',pg.evaluate("__mrt.S.seg.regs[0].tris")==big)
    # split the top plane with a line across the middle of the part (view from top)
    sel(pg,[0])
    a=pg.evaluate("(()=>{const r=__mrt.S.seg.regs[0].fit; return __mrt.project([r.p[0],r.p[1]-40,r.p[2]])})()"); c=pg.evaluate("(()=>{const r=__mrt.S.seg.regs[0].fit; return __mrt.project([r.p[0],r.p[1]+40,r.p[2]])})()")
    pg.evaluate("([a,c])=>__mrt.segCut(a,c)",[a,c])
    ok('Split by a line: two planes from one',pg.evaluate(REGS)==n+1 and pg.evaluate("[...__mrt.S.seg.sel].every(r=>__mrt.S.seg.regs[r].type=='plane')"),pg.evaluate(REGS))
    pg.click('#segMerge')
    ok('Merge back: one plane again',pg.evaluate(REGS)==n and pg.evaluate("__mrt.S.seg.regs[[...__mrt.S.seg.sel][0]].type")=='plane')
    # kind: force a cylinder region to freeform, then automatic again
    ci=pg.evaluate("__mrt.S.seg.regs.findIndex(g=>g.type=='cyl')")
    sel(pg,[ci]); pg.select_option('#segType','free'); pg.click('#segSetType')
    ok('Kind forced to Freeform',pg.evaluate("__mrt.S.seg.regs[[...__mrt.S.seg.sel][0]].type")=='free')
    pg.select_option('#segType','auto'); pg.click('#segSetType')
    ok('Automatic kind again: cylinder',pg.evaluate("__mrt.S.seg.regs[[...__mrt.S.seg.sel][0]].type")=='cyl')
    # dissolve a small region
    m=pg.evaluate(REGS); sel(pg,[m-1]); pg.click('#segDissolve')
    ok('Dissolve gives the region to its neighbours',pg.evaluate(REGS)==m-1)
    # resegment the two largest regions merged
    sel(pg,[0,1]); pg.click('#segMerge'); m=pg.evaluate(REGS)
    pg.click('#segReseg'); pg.wait_for_function(REGS+"=="+str(m+1),timeout=60000)
    ok('Resegment splits the merged planes again',pg.evaluate("[...__mrt.S.seg.sel].every(r=>__mrt.S.seg.regs[r].type=='plane')"))
    # clicking the view selects the region under the cursor
    q=pg.evaluate("(()=>{const r=__mrt.S.seg.regs[0].fit; return __mrt.project(r.p)})()")
    box=pg.evaluate("(()=>{const r=document.getElementById('gl').getBoundingClientRect();return [r.left,r.top]})()")
    pg.evaluate("__mrt.S.seg.sel.clear()"); pg.mouse.click(box[0]+q[0],box[1]+q[1]); pg.wait_for_timeout(100)
    ok('Click on the mesh picks a region',pg.evaluate("__mrt.S.seg.sel.size")==1)
    # create surfaces
    k=pg.evaluate(REGS)
    pg.click('#segMake'); pg.wait_for_timeout(300)
    ok('Create surfaces: one body per region',pg.evaluate("__mrt.S.bodies.length")==k+1,pg.evaluate("__mrt.S.bodies.length"))
    ok('Surfaces are open meshes, not shown as holes',pg.evaluate("__mrt.S.bodies.slice(1).every(b=>b.geo.surf && __mrt.core.borderEdges(b.geo.positions,b.geo.indices).length>0 && __mrt.holesOf(b.geo).edges==0)"))
    ok('Triangles all kept',pg.evaluate("__mrt.S.bodies.slice(1).reduce((s,b)=>s+b.geo.indices.length,0)==__mrt.S.bodies[0].geo.indices.length"))
    ok('Source body hidden, surfaces in the body list',pg.evaluate("!__mrt.S.bodies[0].visible && document.querySelectorAll('#bodyList .brow:not(.hd)').length==__mrt.S.bodies.length"))
    ok('Names carry the kind',pg.evaluate("__mrt.S.bodies.some(b=>/_Cylinder/.test(b.name)) && __mrt.S.bodies.some(b=>/_Plane/.test(b.name))"))
    pg.evaluate("__mrt.sesRoundTrip()"); pg.wait_for_timeout(500)
    ok('Session keeps the surfaces open (no holes)',pg.evaluate("__mrt.S.bodies.length")==k+1 and pg.evaluate("__mrt.S.bodies.slice(1).every(b=>b.geo.surf&&__mrt.holesOf(b.geo).edges==0)"))
    pg.screenshot(path='/tmp/seg2.png')
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
