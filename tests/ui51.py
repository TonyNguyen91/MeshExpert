# Browser test (v1.36.0): Drawing — dimensions dragged both ways, section views.
# - a picked dimension: across its line moves the line, along it slides the text (past the arrows the line runs on);
#   Shift keeps one direction; the overall sizes (Length / Width / Height) the same way; right-click puts the text back
# - Section View tool: a point on a view, then a click beside it: left / right = vertical cut aligned horizontally,
#   above / below = horizontal cut aligned vertically; cut faces hatched; the section slides only along its alignment,
#   flips its looking direction when dragged past its parent; the cutting line can be dragged; kept in the session
# Run: python3 ui51.py <fixtures folder> [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else ''));  fails+= (not c); sys.stdout.flush()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True); pg=ctx.new_page()
    pg.add_init_script('delete window.showDirectoryPicker')
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('dialog',lambda d: d.accept())
    pg.goto('file://'+os.path.abspath(PAGE))
    J=lambda e: pg.evaluate(e)
    ok("Version",True) if 0 else ok("Version 1.36.0",J("document.getElementById('appVer').textContent")=='v1.36.0')
    pg.set_input_files('#file',[S+'/hollow.stl']); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(300)
    pg.click('#b_dws'); pg.wait_for_function("(__mrt.v6().nprev||0)>=1",timeout=60000); pg.wait_for_timeout(500)
    def setv(k,v):
        J("(()=>{const e=document.getElementById('%s');if(e.type==='checkbox')e.checked=%s;else e.value='%s';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()"%(k,'true' if v is True else 'false' if v is False else 'null',v)); pg.wait_for_timeout(300)
    def settle(n=None):
        n0=J("__mrt.v6().nprev||0") if n is None else n
        pg.wait_for_function("(__mrt.v6().nprev||0)>%d"%n0,timeout=60000); pg.wait_for_timeout(400)
    # only the front view, smaller, so there is room around it
    n0=J("__mrt.v6().nprev")
    J("document.querySelectorAll('.v6v').forEach(c=>{c.checked=c.dataset.v==='front';c.dispatchEvent(new Event('change',{bubbles:true}))})")
    setv('v6Iso',False); setv('v6Zm','30'); setv('v6DimW',True); setv('v6DimH',True); setv('v6DimD',False)
    settle(n0)
    scr=lambda x,y: J("(()=>{const r=__mrt.v6Scr({x:%f,y:%f,w:0,h:0});return [r.x,r.y]})()"%(x,y))
    hit=lambda k,extra='': J("__mrt.v6().prev.hits.find(h=>h.kind==='%s'%s)"%(k,extra))
    fr=lambda n: J("__mrt.v6().prev.frames['%s']"%n)
    F=fr('front'); W=J("__mrt.v6().lay.W"); H=J("__mrt.v6().lay.H")
    # ---------- overall size dims: drag along (text slides) and across (line moves)
    h=hit('odim',"&&h.key==='W'"); a=scr(h['r']['x']+h['r']['w']/2,h['r']['y']+h['r']['h']*0.6)
    pg.mouse.move(*a); pg.mouse.down(); pg.mouse.move(a[0]+60,a[1]+3,steps=6); pg.mouse.up(); pg.wait_for_timeout(300)
    ods=J("__mrt.v6().ods.W||0"); ok('Overall length: dragging sideways slides the text',ods>3,ods)
    h2=hit('odim',"&&h.key==='W'"); ok('Hit box follows the text',h2['r']['x']+h2['r']['w']>=h['r']['x']+h['r']['w'])
    odo0=J("__mrt.v6().odo.W||0"); a=scr(h2['r']['x']+h2['r']['w']/2,h2['r']['y']+h2['r']['h']*0.6)
    pg.keyboard.down('Shift'); pg.mouse.move(*a); pg.mouse.down(); pg.mouse.move(a[0]+8,a[1]+40,steps=6); pg.mouse.up(); pg.keyboard.up('Shift'); pg.wait_for_timeout(300)
    ok('Shift + drag down: only the line moves away',J("__mrt.v6().odo.W")>odo0+2 and abs(J("__mrt.v6().ods.W")-ods)<1e-6,(odo0,J("__mrt.v6().odo.W"),J("__mrt.v6().ods.W")))
    h=hit('odim',"&&h.key==='H'"); a=scr(h['r']['x']+h['r']['w']/2,h['r']['y']+h['r']['h']/2)
    pg.mouse.move(*a); pg.mouse.down(); pg.mouse.move(a[0],a[1]-50,steps=6); pg.mouse.up(); pg.wait_for_timeout(300)
    ok('Overall height: dragging up slides the text up',J("__mrt.v6().ods.H||0")<-3,J("__mrt.v6().ods.H"))
    # ---------- a picked dimension (bottom corners of the front view)
    sn=J("__mrt.v6().prev.snaps.filter(q=>q.view==='front')")
    bl=max(sn,key=lambda q:q['y']-q['x']); br=max(sn,key=lambda q:q['y']+q['x'])
    J("__mrt.dwAct('dim')"); pg.wait_for_timeout(200)
    for q in [bl,br]: pg.mouse.click(*scr(q['x'],q['y'])); pg.wait_for_timeout(250)
    pg.mouse.click(*scr((bl['x']+br['x'])/2,F['y']-0.12*H)); pg.wait_for_timeout(400)
    J("__mrt.v6().dt&&__mrt.dwAct('dim')"); pg.wait_for_timeout(200)
    dm=J("__mrt.v6().dims['6v'][0]"); ok('Dimension placed (horizontal)',dm and dm['t']=='h',dm)
    h=hit('dim'); P1=h['P1']; P2=h['P2']; a=scr((P1['x']+P2['x'])/2,P1['y']-2)
    pg.mouse.move(*a); pg.mouse.down(); pg.mouse.move(a[0]+250,a[1]-30,steps=8); pg.mouse.up(); pg.wait_for_timeout(300)
    d2=J("__mrt.v6().dims['6v'][0]"); ok('Drag both ways: text slides past the arrow and the line moves',(d2.get('s') or 0)>20 and d2['o']>dm['o']+1,(d2.get('s'),dm['o'],d2['o']))
    h=hit('dim'); ok('Hit box covers the moved text',h['r']['x']+h['r']['w']>max(P1['x'],P2['x'])+20)
    J("(()=>{const d=__mrt.v6().dims['6v'][0];delete d.s;__mrt.v6Paint()})()")
    # ---------- section view: vertical cut through the middle of the front view, placed left
    n0=J("__mrt.v6().nprev"); F=fr('front')
    J("__mrt.dwAct('sec')"); pg.wait_for_timeout(200)
    ok('Section tool on (ribbon button lit)',J("!!__mrt.v6().sct && document.querySelector('#dwsRibbon .rpage.on button[data-act=sec]').classList.contains('hl')"))
    pg.mouse.click(*scr(F['x']+F['w']*0.5,F['y']+F['h']*0.37)); pg.wait_for_timeout(200)
    tgt=scr(F['x']-0.05*W,F['y']+F['h']*0.5); pg.mouse.move(*tgt,steps=4); pg.wait_for_timeout(200)
    ok('Preview: vertical cut, placed left',J("JSON.stringify(__mrt.v6().sct.pl&&[__mrt.v6().sct.pl.ax,__mrt.v6().sct.pl.sd])")=='["v","l"]')
    pw=J("__mrt.v6().sct.pl.w"); tgt=scr(F['x']-0.05*W-pw/2,F['y']+F['h']*0.5); pg.mouse.move(*tgt,steps=2)
    pg.mouse.click(*tgt); settle(n0)
    sc=J("__mrt.v6().secs['6v'][0]"); ok('Section A made: vertical cut, left, through the middle',sc and sc['n']=='A' and sc['ax']=='v' and sc['sd']=='l' and abs(sc['c'])<3,sc)
    S1=fr('s:%d'%sc['id']); F=fr('front')
    ok('Section view drawn left of the front view, same height',S1 and S1['x']+S1['w']<F['x'] and abs((S1['y']+S1['h']/2)-(F['y']+F['h']/2))<1.5,(S1,F))
    # hatching: dark pixel share of the section picture (walls cut) vs. the same view uncut (the left view)
    dark="(c=>{const g=c.getContext('2d'),d=g.getImageData(0,0,c.width,c.height).data;let n=0,a=0;for(let i=0;i<d.length;i+=4){if(d[i+3]<10)continue;a++;if(d[i]<60&&d[i+1]<60&&d[i+2]<60)n++}return n/Math.max(1,a)})"
    dk=J(dark+"(__mrt.v6().prev.secs[%d].cv)"%sc['id'])
    ok('Cut faces hatched',dk>0.04,round(dk,4))
    ok('Cutting line and section label on the sheet',hit('cut') is not None and hit('sec') is not None)
    ok('Section view in the Drawing Tree',J("[...document.querySelectorAll('#dwsTree .dwsNode.view')].some(n=>/A-A/.test(n.textContent))"))
    # dimension tool snaps on the section view too
    ok('Section view has pick points for dimensions',J("__mrt.v6().prev.snaps.some(q=>q.view==='s:%d')"%sc['id']))
    # drag the section: only along the row
    a=scr(S1['x']+S1['w']/2,S1['y']+S1['h']/2); p0=sc['p']
    pg.mouse.move(*a); pg.mouse.down(); pg.mouse.move(a[0]-40,a[1]+60,steps=6); pg.mouse.up(); pg.wait_for_timeout(300)
    S2=fr('s:%d'%sc['id']); ok('Dragged section moves only along its row',J("__mrt.v6().secs['6v'][0].p")<p0 and abs(S2['y']-S1['y'])<1e-6,(p0,J("__mrt.v6().secs['6v'][0].p")))
    # drag the cutting line: the cut moves, a new render follows
    n0=J("__mrt.v6().nprev"); h=hit('cut'); a=scr(h['r']['x']+h['r']['w']/2,h['r']['y']+h['r']['h']*0.3)
    pg.mouse.move(*a); pg.mouse.down(); pg.mouse.move(a[0]+30,a[1],steps=6); pg.mouse.up(); settle(n0)
    ok('Dragging the cutting line moves the cut',J("__mrt.v6().secs['6v'][0].c")>sc['c']+2,J("__mrt.v6().secs['6v'][0].c"))
    # drag the section past the front view: it looks from the right now
    n0=J("__mrt.v6().nprev"); S2=fr('s:%d'%sc['id']); F=fr('front'); a=scr(S2['x']+S2['w']/2,S2['y']+S2['h']/2); b2=scr(F['x']+F['w']+0.15*W,S2['y']+S2['h']/2)
    pg.mouse.move(*a); pg.mouse.down(); pg.mouse.move(*b2,steps=10); pg.mouse.up(); settle(n0)
    ok('Dragged past the parent: looks from the other side',J("__mrt.v6().secs['6v'][0].sd")=='r')
    # second section: horizontal cut, placed below
    n0=J("__mrt.v6().nprev"); F=fr('front')
    J("__mrt.dwAct('sec')"); pg.mouse.click(*scr(F['x']+F['w']*0.3,F['y']+F['h']*0.5)); pg.wait_for_timeout(200)
    tgt=scr(F['x']+F['w']*0.6,F['y']+F['h']+0.05*H); pg.mouse.move(*tgt,steps=4); pg.wait_for_timeout(200)
    ph=J("__mrt.v6().sct.pl.h"); tgt=scr(F['x']+F['w']*0.6,F['y']+F['h']+0.05*H+ph/2); pg.mouse.move(*tgt,steps=2); pg.mouse.click(*tgt); settle(n0)
    s2=J("__mrt.v6().secs['6v'][1]"); ok('Section B: horizontal cut, placed below',s2 and s2['n']=='B' and s2['ax']=='h' and s2['sd']=='b',s2)
    SB=fr('s:%d'%s2['id']); F=fr('front')
    ok('Section B in the front view column',SB and abs((SB['x']+SB['w']/2)-(F['x']+F['w']/2))<1.5 and SB['y']>F['y']+F['h'],(SB,F))
    pg.screenshot(path='/tmp/ui51_ui.png')
    import base64; open('/tmp/ui51_sheet.png','wb').write(base64.b64decode(J("__mrt.v6Png()").split(',')[1]))
    # flip from the right-click menu: looks from above, moves above the front view
    n0=J("__mrt.v6().nprev")
    hb=hit('sec',"&&h.id===%d"%s2['id']); pg.mouse.click(*scr(hb['r']['x']+hb['r']['w']/2,hb['r']['y']+hb['r']['h']/2),button='right'); pg.wait_for_timeout(200)
    J("[...document.querySelectorAll('#ctx > div')].find(d=>/Đảo hướng/.test(d.textContent)).click()"); settle(n0)
    SB=fr('s:%d'%s2['id']); F=fr('front')
    ok('Flip (menu): section B looks from above, sits above the front view',J("__mrt.v6().secs['6v'][1].sd")=='t' and SB['y']+SB['h']<F['y'],J("__mrt.v6().secs['6v'][1].sd"))
    # session round trip keeps everything
    pdf=bytes(J("__mrt.dwPdf()")); ok('PDF with section views',len(pdf)>1000 and pdf[:4]==b'%PDF')
    before=J("JSON.stringify([__mrt.v6().secs['6v'].map(x=>[x.n,x.ax,x.sd,x.c]),__mrt.v6().ods,__mrt.v6().odo])")
    J("__mrt.sesRoundTrip()"); pg.wait_for_timeout(2500)
    after=J("JSON.stringify([__mrt.v6().secs['6v'].map(x=>[x.n,x.ax,x.sd,x.c]),__mrt.v6().ods,__mrt.v6().odo])")
    ok('Sections and dimension placements kept through session save / open',before==after,(before,after))
    # delete a section from the keyboard (picked in the tree)
    n0=J("__mrt.v6().nprev")
    J("(()=>{const n=[...document.querySelectorAll('#dwsTree .dwsNode.view')].find(n=>/A-A/.test(n.textContent));n.click()})()"); pg.wait_for_timeout(200)
    pg.mouse.move(*scr(10,10)); pg.keyboard.press('Delete'); pg.wait_for_timeout(800)
    ok('Delete removes the picked section view',J("__mrt.v6().secs['6v'].map(x=>x.n).join()")=='B',J("__mrt.v6().secs['6v'].map(x=>x.n).join()"))
    ok('No page errors',not errs,errs)
    b.close()
print('ALL OK' if not fails else 'FAILS %d'%fails)
