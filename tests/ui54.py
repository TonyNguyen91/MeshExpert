# Browser test (v1.30.1): Mesh -> STEP. A turned part exported from CAD becomes a solid on 6 exact faces (2 planes ends,
# shoulder plane, 2 cylinders, chamfer cone), the face groups come back as Segment regions coloured by type, the
# mesh | solid view has a divider (slider + handle), a region set to Freeform by hand is built as facets, Save STEP
# and the ribbon STEP button write the solid.
# Run: python3 ui53.py <fixtures folder> [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True,accept_downloads=True); pg=ctx.new_page()
    pg.add_init_script('delete window.showDirectoryPicker')
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.30.1',pg.evaluate("document.getElementById('appVer').textContent")=='v1.30.1')
    ok('Mesh -> STEP right after Segment tool on the Mesh tab',pg.evaluate("[...document.querySelectorAll('#ribbon .mtb')].map(b=>b.dataset.pop).slice(3,5).join()")=='seg,m2s')
    pg.click('#rtabs [data-tab=mesh]')   # Mesh tab tools open as dialogs (v1.30.1)
    pg.click('#ribbon .mtb[data-pop=seg]')
    pg.click('#ribbon .mtb[data-pop=m2s]')
    pg.evaluate("pop_seg.style.left='10px';pop_m2s.style.left=(pop_m2s.offsetParent.clientWidth-374)+'px'")   # keep the split divider and the region list uncovered
    ok('Sliders with number boxes',pg.evaluate("['m2sTol','m2sDiv','m2sMaxT'].every(k=>document.getElementById(k+'R').type=='range'&&document.getElementById(k).type=='number')"))
    pg.set_input_files('#file',[S+'/m2s_part.stl']); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(300)
    pg.set_input_files('#file',[S+'/block.stl']); pg.wait_for_function("__mrt.S.bodies.length==2"); pg.wait_for_timeout(300)
    pg.evaluate("(()=>{__mrt.S.sel.clear();__mrt.S.bodies.forEach(b=>__mrt.S.sel.add(b))})()"); pg.click('#m2sRun'); pg.wait_for_timeout(300)
    ok('Two meshes ticked: asks for one, names them',pg.evaluate("__mrt.S.bodies.length")==2 and 'block' in pg.inner_text('#status') and 'm2s_part' in pg.inner_text('#status'),pg.inner_text('#status'))
    pg.evaluate("__mrt.delBodies([__mrt.S.bodies[1]])"); pg.wait_for_timeout(200)
    pg.evaluate("(()=>{__mrt.S.sel.clear();__mrt.S.sel.add(__mrt.S.bodies[0])})()")
    pg.click('#m2sRun'); pg.wait_for_function("__mrt.S.m2s.info&&__mrt.S.bodies.length==2&&document.getElementById('busy').style.display=='none'",timeout=600000)
    info=pg.evaluate("__mrt.S.m2s.info"); cad=pg.evaluate("(()=>{const b=__mrt.S.bodies[1];return {name:b.name,step:b.geo.step||'',brep:!!b.geo.brep,edges:b.geo.brepE?b.geo.brepE.length:0}})()")
    ok('A solid body next to the mesh',cad['name']=='m2s_part_solid' and cad['brep'] and cad['edges']>0,cad['name'])
    ok('6 exact faces, no facets',info['surface']==6 and info['facet']==0,(info['surface'],info['facet']))
    kinds=sorted(g['kind'] for g in info['groups'])
    ok('Planes, cylinders and the chamfer cone',kinds==['cone','cyl','cyl','plane','plane','plane'],kinds)
    ok('Largest difference within 0.01 mm',info['maxDev']<0.01,info['maxDev'])
    st=cad['step']
    ok('STEP has PLANE, CYLINDRICAL_SURFACE, CONICAL_SURFACE, a closed shell',all(k in st for k in ['PLANE(','CYLINDRICAL_SURFACE(','CONICAL_SURFACE(','CLOSED_SHELL(']))
    ok('Result text shows the counts',('6' in pg.inner_text('#m2sRes')) and pg.inner_text('#m2sLeg').strip()!='',pg.inner_text('#m2sRes'))
    sg=pg.evaluate("(()=>{const s=__mrt.S.seg;return {n:s.regs.length,body:s.body===__mrt.S.bodies[0],byType:s.byType,cols:s.regs.map(r=>r.type+':'+r.color.join(','))}})()")
    ok('Face groups are Segment regions on the mesh, coloured by type',sg['n']==6 and sg['body'] and sg['byType'] and len(set(sg['cols']))==3 and len(set(c.split(':')[1] for c in sg['cols']))==3,sg)
    ok('Face map view: mesh shown, solid hidden',pg.evaluate("__mrt.S.bodies[0].visible&&!__mrt.S.bodies[1].visible"))
    pg.select_option('#m2sView','cad'); pg.wait_for_timeout(200)
    ok('Solid view: solid shown, mesh hidden',pg.evaluate("!__mrt.S.bodies[0].visible&&__mrt.S.bodies[1].visible"))
    pg.select_option('#m2sView','split'); pg.wait_for_timeout(300)
    ok('Mesh | Solid: both shown, divider handle visible',pg.evaluate("__mrt.S.bodies[0].visible&&__mrt.S.bodies[1].visible&&getComputedStyle(document.getElementById('m2sDivH')).display=='block'"))
    pg.fill('#m2sDiv','30'); pg.dispatch_event('#m2sDiv','input'); pg.wait_for_timeout(200)
    ok('Divider number moves the handle and the slider',pg.evaluate("parseFloat(document.getElementById('m2sDivH').style.left)==30&&document.getElementById('m2sDivR').value=='30'"))
    pg.evaluate("pop_seg.style.visibility='hidden'")   # the drag path crosses the Segment dialog
    box=pg.locator('#main').bounding_box(); hb=pg.locator('#m2sDivH').bounding_box()
    pg.mouse.move(hb['x']+hb['width']/2,box['y']+200); pg.mouse.down(); pg.mouse.move(box['x']+box['width']*0.7,box['y']+200,steps=5); pg.mouse.up(); pg.wait_for_timeout(200)
    ok('Dragging the handle moves the divider',abs(pg.evaluate("__mrt.S.m2s.frac")-0.7)<0.02 and pg.input_value('#m2sDivR')=='70',pg.evaluate("__mrt.S.m2s.frac"))
    pg.evaluate("pop_seg.style.visibility=''")
    pg.screenshot(path='/tmp/m2s_split.png')
    # phase 2: the cone region set to Freeform by hand -> built as facets
    pg.click('#segList .segrow[data-r="%d"]'%pg.evaluate("__mrt.S.seg.regs.findIndex(r=>r.type=='cone')"))
    pg.select_option('#segType','free'); pg.click('#segSetType'); pg.wait_for_timeout(200)
    pg.click('#m2sBuild'); pg.wait_for_function("document.getElementById('busy').style.display=='none'&&__mrt.S.m2s.info.surface==5",timeout=600000)
    i2=pg.evaluate("__mrt.S.m2s.info")
    ok('Build from regions: the Freeform region is facets, the rest exact',i2['surface']==5 and i2['facet']>0 and pg.evaluate("__mrt.S.bodies.length")==2,(i2['surface'],i2['facet']))
    ok('The same solid body is updated',pg.evaluate("__mrt.S.bodies[1].geo.step.indexOf('CONICAL_SURFACE(')<0"))
    pg.click('#segList .segrow[data-r="%d"]'%pg.evaluate("__mrt.S.seg.regs.findIndex(r=>r.forced=='free')"))
    pg.select_option('#segType','cone'); pg.click('#segSetType'); pg.wait_for_timeout(200)
    pg.click('#m2sBuild'); pg.wait_for_function("document.getElementById('busy').style.display=='none'&&__mrt.S.m2s.info.surface==6",timeout=600000)
    ok('Type set to Cone by hand: 6 exact faces again',pg.evaluate("__mrt.S.m2s.info.facet")==0)
    with pg.expect_download() as dl: pg.click('#m2sExp')
    d=dl.value; t=open(d.path()).read()
    ok('Save STEP writes the solid',d.suggested_filename=='m2s_part_solid.step' and 'CONICAL_SURFACE(' in t,d.suggested_filename)
    # the ribbon STEP button: the solid moved by 100 mm in X is read back and written where it stands
    pg.evaluate("(()=>{const b=__mrt.S.bodies[1];b.matrix[12]=100;__mrt.S.sel.clear();__mrt.S.sel.add(b)})()")
    with pg.expect_download() as dl: pg.evaluate("document.getElementById('bStep').click()")
    t2=open(dl.value.path()).read()
    ok('Ribbon STEP: the moved solid is written',('CYLINDRICAL_SURFACE(' in t2) and t2!=t)
    pg.click('#bUndo'); pg.wait_for_timeout(300)
    ok('Undo goes back to the previous solid',pg.evaluate("__mrt.S.bodies.length==2&&__mrt.S.bodies[1].geo.step.indexOf('CONICAL_SURFACE(')<0"))
    n=pg.evaluate("__mrt.sesRoundTrip()"); pg.wait_for_timeout(500)
    ok('Session file keeps the solid (STEP and its edges)',pg.evaluate("(()=>{const b=__mrt.S.bodies.find(x=>x.name=='m2s_part_solid');return !!(b&&b.geo.step&&b.geo.step.indexOf('CYLINDRICAL_SURFACE(')>0&&b.geo.brepE&&b.geo.brepE.length)})()"))
    # quick refusals: an open mesh and a mesh of two pieces are refused at once, without running the engine
    pg.evaluate("(()=>{const b=__mrt.S.bodies.find(x=>x.name=='m2s_part');__mrt.S.bodies.forEach(x=>x.visible=true);const P=Array.from(b.geo.positions),I=Array.from(b.geo.indices);__mrt.setGeo(b,new Float32Array(P),new Uint32Array(I.slice(0,I.length-3)));__mrt.S.sel.clear();__mrt.S.sel.add(b)})()")
    t0=pg.evaluate("performance.now()"); pg.click('#m2sRun'); pg.wait_for_timeout(200)
    ok('Open mesh refused at once with the count of open edges',('3' in pg.inner_text('#status')) and ('hở' in pg.inner_text('#status')) and pg.evaluate("document.getElementById('busy').style.display")!='flex',pg.inner_text('#status'))
    pg.evaluate("(()=>{const b=__mrt.S.bodies.find(x=>x.name=='m2s_part');const P=Array.from(b.geo.positions),I=Array.from(b.geo.indices),n=P.length/3;const P2=P.concat(P.map((v,i)=>i%3==0?v+100:v));const I2=I.concat(I.map(v=>v+n));__mrt.setGeo(b,new Float32Array(P2),new Uint32Array(I2))})()")
    pg.click('#m2sRun'); pg.wait_for_timeout(200)
    ok('Two pieces refused at once',('rời' in pg.inner_text('#status')),pg.inner_text('#status'))
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS %d'%fails if fails else 'ALL OK')
