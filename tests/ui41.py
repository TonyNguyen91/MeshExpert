# Browser test (v1.7.1): support settings loaded from a Voxeldance .vdssf file, remembered, and the drawing beside the panel.
# Run: python3 ui41.py <fixtures folder> [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
SHOT=os.environ.get('SHOT','')
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c)
V="JSON.stringify(['supAng','supD','supBD','supBO','supMinA','supLowI','supLowR','supTip','supPen','supHead','supHeadW','supRot','supBodyT','supBodyB','supDW','supDA','supDE','supFootR','supFootH','supShort'].map(i=>+document.getElementById(i).value).concat([supShape.value,supFootOn.checked,supRaftOn.checked,supReinf.checked,supShortOn.checked,supOnPart.checked,supBraceOn.checked]))"
VD=[35,2.8,1.5,0.125,1,2,1.5,0.25,0.1,2,1,15,1,1.3,6,45,1,4,2,1,'4',True,False,True,True,True,True]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.7.1',pg.evaluate("document.getElementById('appVer').textContent")=='v1.7.1')
    import json
    ok('Defaults are Smart Support for SLA - Default',json.loads(pg.evaluate(V))==VD,pg.evaluate(V))
    ok('Drawing hidden while the panel is closed',pg.evaluate("getComputedStyle(supFig).display")=='none')
    pg.click('.popb[data-pop=sla]'); pg.wait_for_timeout(300)
    box=pg.evaluate("(()=>{const a=pop_sla.getBoundingClientRect(),b=supFig.getBoundingClientRect();return [a.right,b.left,a.top,b.top,b.width,b.height,getComputedStyle(supFig).display]})()")
    ok('Drawing shown right beside the panel',box[6]=='block' and 0<=box[1]-box[0]<=10 and abs(box[2]-box[3])<1 and box[4]>300 and box[5]>400,box)
    # the drawing follows the numbers
    pg.fill('#supHead','6'); pg.wait_for_timeout(100)
    ok('Typing a number redraws (slider follows too)',pg.evaluate("supHeadR.value")=='6' and 'đầu 6' in pg.evaluate("supFig.textContent"))
    # hovering a row lights its part of the drawing
    pg.evaluate("document.activeElement.blur()"); pg.mouse.move(900,500); pg.wait_for_timeout(100)
    n0=pg.evaluate("supFig.innerHTML.split('#f0a030').length")
    pg.hover('#supBodyB'); pg.wait_for_timeout(100)
    n1=pg.evaluate("supFig.innerHTML.split('#f0a030').length")
    ok('Hover lights its part of the drawing',n1>n0+2 and pg.evaluate("__mrt.S.sla.figK")=='bodyb',(n0,n1))
    pg.mouse.move(900,500); pg.wait_for_timeout(100)
    ok('Leaving the section clears the highlight',pg.evaluate("__mrt.S.sla.figK")=='')
    pg.select_option('#supShape','0'); pg.wait_for_timeout(100)
    ok('Round section drawn as a circle',pg.evaluate("!!supFig.querySelector('circle[r=\"15\"]')"))
    if SHOT:
        pg.hover('#supDA'); pg.wait_for_timeout(100); pg.screenshot(path=SHOT)
    # remembered after reload
    pg.fill('#supD','4'); pg.dispatch_event('#supD','change'); pg.reload(); pg.wait_for_timeout(500)
    ok('Settings remembered',pg.evaluate("supD.value")=='4' and pg.evaluate("supShape.value")=='0' and pg.evaluate("supHead.value")=='6')
    # load the Voxeldance file
    pg.click('.popb[data-pop=sla]'); pg.wait_for_timeout(200)
    pg.set_input_files('#supVdFile',S+'/sla_default.vdssf'); pg.wait_for_timeout(500)
    ok('Voxeldance .vdssf loaded: every setting back to the file',json.loads(pg.evaluate(V))==VD,pg.evaluate(V))
    ok('Result line names the file',pg.evaluate("slaRes.textContent").startswith('Đã nạp') and 'sla_default.vdssf' in pg.evaluate("slaRes.textContent"),pg.evaluate("slaRes.textContent"))
    # square vs round: the square body has fewer triangles
    pg.set_input_files('#file',[S+'/boss.stl']); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(300)
    pg.evaluate("__mrt.S.sel.add(__mrt.S.bodies[0])"); pg.click('#slaGo'); pg.wait_for_timeout(1200)
    pg.evaluate("__mrt.S.sel.clear();__mrt.S.sel.add(__mrt.S.bodies[0])")
    T="__mrt.S.bodies.filter(b=>/^SLA_sup_/.test(b.name)).reduce((s,b)=>s+b.geo.indices.length/3,0)"
    pg.click('#supGo'); pg.wait_for_timeout(2000); tq=pg.evaluate(T)
    pg.select_option('#supShape','0'); pg.click('#supGo'); pg.wait_for_timeout(2000); tr=pg.evaluate(T)
    ok('Square bodies: fewer triangles than round',0<tq<tr,(tq,tr))
    res=pg.evaluate("slaRes.textContent"); ok('Supports made with the Voxeldance settings',res.startswith('Đã tạo'),res)
    pg.click('#supReset'); pg.wait_for_timeout(100)
    ok('Defaults button',json.loads(pg.evaluate(V))==VD)
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
