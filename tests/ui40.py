# Browser test (v1.7.3): SLA supports for the parts laid out on the plate.
# Run: python3 ui40.py <fixtures folder> [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
SHOT=os.environ.get('SHOT','')
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True,accept_downloads=True); pg=ctx.new_page()
    pg.add_init_script('delete window.showDirectoryPicker')
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('dialog',lambda d: d.accept())
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.31.0',pg.evaluate("document.getElementById('appVer').textContent")=='v1.31.0')
    pg.set_input_files('#file',[S+'/cshape.stl',S+'/rd_sphere.stl',S+'/boss.stl']); pg.wait_for_function("__mrt.S.bodies.length==3"); pg.wait_for_timeout(300)
    M="JSON.stringify(__mrt.S.bodies.map(b=>b.matrix.map(v=>+v.toFixed(6))))"; m0=pg.evaluate(M)
    pg.click('.popb[data-pop=sla]'); pg.wait_for_timeout(300)
    ok('Support section with a slider for every number',pg.evaluate("['supAng','supD','supBD','supBO','supMinA','supLowI','supLowR','supTip','supPen','supHead','supHeadW','supBotPen','supBotTip','supRot','supBodyT','supBodyB','supDW','supDA','supDE','supRatio','supFootR','supFootH','supWall','supShort'].every(i=>document.getElementById(i+'R') && document.getElementById(i+'R').type=='range')"))
    pg.click('.slaTabs [data-t=sup]'); pg.click('#supOnPart')   # nothing standing on the part (checks below)
    pg.evaluate("__mrt.S.bodies.forEach(b=>__mrt.S.sel.add(b))"); pg.click('.slaTabs [data-t=plate]'); pg.click('#slaGo'); pg.wait_for_timeout(1500)
    pg.evaluate("__mrt.S.sel.clear(); __mrt.S.bodies.filter(b=>!/^SLA_/.test(b.name)).forEach(b=>__mrt.S.sel.add(b))")
    pg.click('.slaTabs [data-t=sup]'); pg.click('#supGo'); pg.wait_for_function("__mrt.S.bodies.some(b=>/^SLA_sup_/.test(b.name))",timeout=60000); pg.wait_for_timeout(300)
    info=pg.evaluate("""(()=>{const S=__mrt.S, sup=S.bodies.filter(b=>/^SLA_sup_/.test(b.name));
      return sup.map(s=>{const part=S.bodies.find(b=>'SLA_sup_'+b.name==s.name), P=s.geo.positions; let z0=1e9,z1=-1e9; for(let i=2;i<P.length;i+=3){z0=Math.min(z0,P[i]);z1=Math.max(z1,P[i]);}
        let pz0=1e9; const Q=part.geo.positions, m=part.matrix; for(let i=0;i<Q.length;i+=3){const z=m[2]*Q[i]+m[6]*Q[i+1]+m[10]*Q[i+2]+m[14]; pz0=Math.min(pz0,z);}
        return {name:s.name, nt:s.geo.indices.length/3, z0:z0, z1:z1, pz0:pz0};});})()""")
    ok('One support body per part',len(info)==3,[i['name'] for i in info])
    ok('Supports stand on the plate (from z = 0)',all(abs(i['z0'])<1e-4 for i in info),[round(i['z0'],4) for i in info])
    ok('Supports reach up to the parts',all(i['z1']>i['pz0'] for i in info),[(round(i['pz0'],2),round(i['z1'],2)) for i in info])
    res=pg.evaluate("slaRes.textContent"); ok('Result line',res.startswith('Đã tạo') and ' support cho 3 part' in res,res)
    if SHOT: pg.screenshot(path=SHOT)
    # the C shape's upper arm hangs over its lower arm: dropped by default, standing on the lower arm when allowed
    pg.click('#supOnPart'); pg.click('#supGo'); pg.wait_for_timeout(2500)
    tall=pg.evaluate("(()=>{const s=__mrt.S.bodies.find(b=>b.name=='SLA_sup_cshape'); const P=s.geo.positions; let z=0; for(let i=2;i<P.length;i+=3) z=Math.max(z,P[i]); return z;})()")
    ok('C shape: supports allowed on the part reach the upper arm',tall>8,round(tall,2) if isinstance(tall,float) else tall)
    import re
    rr=pg.evaluate("slaRes.textContent"); md=re.search(r'bỏ (\d+) điểm',rr)
    ok('Almost nothing dropped any more (only points right over a vertical wall)',not md or int(md.group(1))<=2,rr)
    if SHOT:
        vis="JSON.stringify(__mrt.S.bodies.map(b=>b.visible))"; v0=pg.evaluate(vis)
        pg.evaluate("__mrt.S.bodies.forEach(b=>b.visible=/cshape/.test(b.name)); document.getElementById('pop_sla').style.left='1150px'")
        pg.click('#bFit')
        pg.wait_for_timeout(500); pg.screenshot(path=SHOT.replace('.png','_c.png')); pg.evaluate('(v=>__mrt.S.bodies.forEach((b,i)=>b.visible=v[i]))('+v0+')')
    pg.click('#supOnPart')
    # denser spacing gives more supports
    n1=pg.evaluate("__mrt.S.bodies.filter(b=>/^SLA_sup_/.test(b.name)).reduce((s,b)=>s+b.geo.indices.length,0)")
    pg.fill('#supD','1.2'); pg.click('#supGo'); pg.wait_for_timeout(2500)
    n2=pg.evaluate("__mrt.S.bodies.filter(b=>/^SLA_sup_/.test(b.name)).reduce((s,b)=>s+b.geo.indices.length,0)")
    ok('Smaller spacing: more supports, old ones replaced',n2>n1 and pg.evaluate("__mrt.S.bodies.filter(b=>/^SLA_sup_/.test(b.name)).length")==3,(n1,n2))
    with pg.expect_download() as d: pg.click('#supMerge')
    ok('Plate exported as one STL',d.value.suggested_filename=='sla_plate.stl')
    pg.click('#bUndo'); pg.wait_for_timeout(300)
    ok('Undo brings back the previous supports',pg.evaluate("__mrt.S.bodies.filter(b=>/^SLA_sup_/.test(b.name)).reduce((s,b)=>s+b.geo.indices.length,0)")==n1)
    pg.evaluate("__mrt.S.bodies.forEach(b=>{ if(!/^SLA_/.test(b.name)) __mrt.S.sel.add(b); })"); pg.click('.slaTabs [data-t=plate]'); pg.click('#slaGoA'); pg.wait_for_timeout(1500)
    ok('Laying out again drops the supports',not pg.evaluate("__mrt.S.bodies.some(b=>/^SLA_sup_/.test(b.name))"))
    pg.click('.slaTabs [data-t=sup]'); pg.click('#supGo'); pg.wait_for_timeout(2500)
    pg.click('#pop_sla .popx'); pg.wait_for_timeout(300)
    ok('Closing the panel: supports and guards put aside, parts back',pg.evaluate("__mrt.S.bodies.length")==3 and pg.evaluate(M)==m0)
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
