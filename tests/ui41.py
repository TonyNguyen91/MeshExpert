# Browser test (v1.8.0): support settings loaded from a Voxeldance .vdssf file, remembered, and the drawing beside the panel.
# Run: python3 ui41.py <fixtures folder> [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
SHOT=os.environ.get('SHOT','')
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c)
V="JSON.stringify(['supAng','supD','supBD','supBO','supMinA','supLowI','supLowR','supTip','supPen','supHead','supHeadW','supBotPen','supBotTip','supRot','supBodyT','supBodyB','supDW','supDA','supDE','supRatio','supFootH','supShort'].map(i=>+document.getElementById(i).value).concat([supShape.value,supLen.value,supFootOn.checked,supPerf.checked,supReinf.checked,supShortOn.checked,supOnPart.checked,supBraceOn.checked]))"
VD=[35,2.8,1.5,0.125,1,2,1.5,0.25,0.1,2,1,0.1,0.25,15,1,1.3,6,45,1,5,2,1,'q','2',True,True,True,True,True,True]
# a small settings file of our own in the .vdssf layout (Qt QDataStream of a QMap<QString, QVariant>), same values as VD
def vdfile():
    import struct,tempfile
    C='structure.connect.'; T='structure.structure.'
    m={'area.criticalAngle':35.,'anchorDis':2.8,'anchorDisBorder':1.5,'borderOffset':.125,'area.minArea':1.,'lowestPtsInterval':2.,'lowestPointinfluenceRadius':1.5,
       C+'topConnect.topWidth':.25,C+'topConnect.distanceInPart':.1,C+'topConnect.tipLength':2.,C+'topConnect.bottomWidth':1.,C+'botConnect.distanceInPart':.1,C+'botConnect.topWidth':.25,
       T+'cluster.topWidth':1.,T+'cluster.bottomWidth':1.3,T+'rotateAngle':15.,T+'diamond.diamondWidth':6.,T+'diamond.diamondAngle':45.,T+'diamond.edgeWidth':1.,T+'h2wRatio':5.,
       C+'platConnect.height':2.,'structure.filter.shortSupLength':1.,C+'platConnect.hasPlatConnect':True,C+'platConnect.enablePerforation':True,'bReinforceLowestPts':True,
       'structure.filter.filterShort':True,T+'locateOnNeightbor':True,'structure.contourType':0,T+'cluster.clusterLengthLevel':2}
    b=struct.pack('>I',len(m))
    for k,v in m.items():
        q=k.encode('utf-16-be'); b+=struct.pack('>I',len(q))+q
        b+=struct.pack('>IBB',1,0,v) if v is True else struct.pack('>IBi',2,0,v) if isinstance(v,int) else struct.pack('>IBd',6,0,v)
    f=os.path.join(tempfile.mkdtemp(),'sla_default.vdssf'); open(f,'wb').write(b); return f
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.25.0',pg.evaluate("document.getElementById('appVer').textContent")=='v1.25.0')
    import json
    ok('Defaults are Smart Support for SLA - Default',json.loads(pg.evaluate(V))==VD,pg.evaluate(V))
    ok('Drawing hidden while the panel is closed',pg.evaluate("getComputedStyle(supFig).display")=='none')
    pg.click('.popb[data-pop=sla]'); pg.wait_for_timeout(300)
    ok('Panel in tabs: Plate / Supports / Export SLC, environment badge shown',pg.evaluate("[...document.querySelectorAll('#pop_sla .slaTabs button')].map(b=>b.dataset.t).join()")=='plate,sup,slc' and pg.evaluate("getComputedStyle(slaBadge).display")!='none')
    ok('Geometry tools locked in the SLA environment, view / plate tools usable',pg.evaluate("getComputedStyle(document.getElementById('bExtrude').closest('.rgrp')).pointerEvents")=='none' and pg.evaluate("getComputedStyle(document.querySelector('.popb[data-pop=sla]').closest('.rgrp')).pointerEvents")!='none')
    pg.click('.slaTabs [data-t=sup]'); pg.mouse.move(900,500); pg.wait_for_timeout(200)
    ok('Drawing not shown until the mouse is on a setting',pg.evaluate("getComputedStyle(supFig).display")=='none')
    pg.hover('#supTip'); pg.wait_for_timeout(150)
    box=pg.evaluate("(()=>{const a=pop_sla.getBoundingClientRect(),b=supFig.getBoundingClientRect(),r=supTip.closest('.row').getBoundingClientRect();return [a.right,b.left,b.top,b.bottom,r.top,r.bottom,b.width,getComputedStyle(supFig).display]})()")
    ok('Hover a setting: drawing right beside the panel, level with the row',box[7]=='block' and 0<=box[1]-box[0]<=10 and box[2]<=box[4] and box[3]>=box[5] and box[6]>300,box)
    pg.mouse.move(900,500); pg.wait_for_timeout(150)
    ok('Mouse leaves: drawing gone',pg.evaluate("getComputedStyle(supFig).display")=='none')
    # the drawing follows the numbers
    pg.fill('#supHead','6'); pg.wait_for_timeout(100)
    ok('Typing a number redraws (slider follows too)',pg.evaluate("supHeadR.value")=='6' and 'đầu 6' in pg.evaluate("supFig.textContent"))
    # hovering a row lights its part of the drawing
    pg.evaluate("document.activeElement.blur()"); pg.mouse.move(900,500); pg.wait_for_timeout(100)
    n0=pg.evaluate("supFig.innerHTML.split('#ff7a3d').length")
    pg.hover('#supBodyB'); pg.wait_for_timeout(100)
    n1=pg.evaluate("supFig.innerHTML.split('#ff7a3d').length")
    ok('Hover lights its part of the drawing',n1>n0+2 and pg.evaluate("__mrt.S.sla.figK")=='bodyb',(n0,n1))
    pg.mouse.move(900,500); pg.wait_for_timeout(100)
    ok('Leaving the section clears the highlight',pg.evaluate("__mrt.S.sla.figK")=='')
    ok('Default contour: square cells with X faces (Voxeldance "Cross")',pg.evaluate("supShape.value")=='q' and pg.evaluate("supFig.textContent").find('vuông 15°')>=0)
    pg.select_option('#supShape','x'); pg.wait_for_timeout(100)
    ok('Plus contour drawn as a plus',pg.evaluate("supFig.textContent").find('chữ thập 15°')>=0)
    if SHOT:
        pg.hover('#supDA'); pg.wait_for_timeout(100); pg.screenshot(path=SHOT)
    # remembered after reload
    pg.fill('#supD','4'); pg.dispatch_event('#supD','change'); pg.reload(); pg.wait_for_timeout(500)
    ok('Settings remembered',pg.evaluate("supD.value")=='4' and pg.evaluate("supShape.value")=='x' and pg.evaluate("supHead.value")=='6')
    # load the Voxeldance file
    pg.click('.popb[data-pop=sla]'); pg.wait_for_timeout(200); pg.click('.slaTabs [data-t=sup]'); 
    pg.set_input_files('#supVdFile',vdfile()); pg.wait_for_timeout(500)
    ok('Voxeldance .vdssf loaded: every setting back to the file',json.loads(pg.evaluate(V))==VD,pg.evaluate(V))
    ok('Result line names the file',pg.evaluate("slaRes.textContent").startswith('Đã nạp') and 'sla_default.vdssf' in pg.evaluate("slaRes.textContent"),pg.evaluate("slaRes.textContent"))
    # a tilted bowl (like the Voxeldance pictures): lattice columns with branches, also standing inside the bowl
    pg.set_input_files('#file',[S+'/sla_bowl.stl']); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(300)
    pg.click('.slaTabs [data-t=plate]'); pg.fill('#slaLift','6'); pg.evaluate("__mrt.S.sel.add(__mrt.S.bodies[0])"); pg.click('#slaGoA'); pg.wait_for_timeout(1200)
    pg.evaluate("__mrt.S.sel.clear();__mrt.S.sel.add(__mrt.S.bodies[0])")
    pg.click('.slaTabs [data-t=sup]'); pg.click('#supGo'); pg.wait_for_function("/cột/.test(slaRes.textContent)",timeout=120000)
    import re
    res=pg.evaluate("slaRes.textContent"); mm=re.search(r'Đã tạo (\d+) support .* (\d+) cột',res)
    ok('Bowl: supports on lattice columns (several contacts per column)',mm and int(mm.group(2))>50 and int(mm.group(1))>2*int(mm.group(2)),res)
    st=pg.evaluate("(()=>{const s=__mrt.S.bodies.find(b=>/^SLA_sup_/.test(b.name)), P=s.geo.positions; let z0=1e9,z1=-1e9; for(let i=2;i<P.length;i+=3){z0=Math.min(z0,P[i]);z1=Math.max(z1,P[i]);} return [z0,z1];})()")
    ok('Bowl supports from the plate up to the high rim',abs(st[0])<1e-4 and st[1]>40,st)
    T="__mrt.S.bodies.filter(b=>/^SLA_sup_/.test(b.name)).reduce((s,b)=>s+b.geo.indices.length/3,0)"
    tx=pg.evaluate(T); pg.select_option('#supShape','x'); pg.click('#supGo'); pg.wait_for_timeout(8000); tq=pg.evaluate(T)
    ok('Plus contour also builds',tq>0 and tq!=tx,(tx,tq))
    pg.click('#supReset'); pg.wait_for_timeout(100)
    ok('Defaults button',json.loads(pg.evaluate(V))==VD)
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
