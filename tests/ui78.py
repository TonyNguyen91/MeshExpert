# Browser test (v1.36.0): shortcuts for every command, on the keyboard and on the mouse (src/keys.js).
# Run: python3 ui78.py [path to index.html] [folder for screenshots]
import sys,os,struct,json,tempfile
from playwright.sync_api import sync_playwright
PAGE=sys.argv[1] if len(sys.argv)>1 and sys.argv[1] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[2] if len(sys.argv)>2 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
TMP=tempfile.mkdtemp()
v=[(x,y,z) for x in(0,20) for y in(0,20) for z in(0,20)]
T=[t for a,b,c,d in((0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)) for t in((v[a],v[b],v[c]),(v[a],v[c],v[d]))]
with open(TMP+'/a.stl','wb') as f:
    f.write(b'\0'*80+struct.pack('<I',len(T)))
    for t in T: f.write(struct.pack('<12fH',0,0,0,*t[0],*t[1],*t[2],0))
with sync_playwright() as p:
    br=p.chromium.launch(args=['--use-gl=swiftshader','--enable-unsafe-swiftshader']); cx=br.new_context(viewport={'width':1920,'height':1000}); pg=cx.new_page(); J=pg.evaluate
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    url='file://'+os.path.abspath(PAGE); pg.goto('about:blank'); pg.goto(url); ok('Version 1.36.0',J("document.getElementById('appVer').textContent")=='v1.36.0')
    cdp=cx.new_cdp_session(pg); BIT={'left':1,'right':2,'middle':4,'back':8,'forward':16}; CX,CY=900,560
    def btn(b,mod=0,x=None,y=None,dx=0):
        x=CX if x is None else x; y=CY if y is None else y
        cdp.send('Input.dispatchMouseEvent',dict(type='mouseMoved',x=x,y=y,modifiers=mod))
        cdp.send('Input.dispatchMouseEvent',dict(type='mousePressed',x=x,y=y,button=b,buttons=BIT[b],clickCount=1,modifiers=mod))
        if dx: cdp.send('Input.dispatchMouseEvent',dict(type='mouseMoved',x=x+dx,y=y,button=b,buttons=BIT[b],modifiers=mod))
        cdp.send('Input.dispatchMouseEvent',dict(type='mouseReleased',x=x+dx,y=y,button=b,buttons=0,clickCount=1,modifiers=mod)); pg.wait_for_timeout(150)
    def wheel(d,mod): cdp.send('Input.dispatchMouseEvent',dict(type='mouseWheel',x=CX,y=CY,deltaX=0,deltaY=d,modifiers=mod)); pg.wait_for_timeout(200)
    def key(k): pg.keyboard.press(k); pg.wait_for_timeout(150)
    on=lambda q: J("(q)=>document.querySelector(q).classList.contains('on')",q)
    def panel(o=True):
        if pg.is_visible('#setdlg')!=o: pg.click('#bSet')
        if o: pg.click('#setTabs [data-k=keys]')
    cell=lambda i,s: '#keyTbl tr[data-id="%s"] input[data-s="%d"]'%(i,s)
    val=lambda i,s: pg.input_value(cell(i,s))
    def put(i,s,k): pg.fill('#keyFind',''); pg.click(cell(i,s)); key(k)
    def putm(i,b,mod=0):
        pg.fill('#keyFind',''); pg.click(cell(i,1)); r=pg.locator(cell(i,1)).bounding_box(); btn(b,mod,r['x']+20,r['y']+8)
    pg.set_input_files('#file',TMP+'/a.stl'); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(400)
    nb=lambda: J("__mrt.S.bodies.length"); zoom=lambda: J("__mrt.cam().zoom"); tool=lambda: J("__mrt.S.tool")
    # ---- defaults
    key('Alt+Digit3'); ok('Alt+3 opens Section',on('#pop_section')); key('Alt+Digit3'); ok('Alt+3 closes it again',not on('#pop_section'))
    key('3'); ok('3 runs Extrude',J("document.getElementById('status')?document.body.innerText.includes('sketch với biên dạng kín'):false"))
    ok('Tooltips show the keys',J("document.getElementById('bExtrude').title").endswith('[3]') and J("document.querySelector('#ribbon [data-pop=section]').title").endswith('[Alt+3]'))
    # ---- every button of the ribbons has a line
    panel(); miss=J("""[...document.querySelectorAll('#ribbon button,#tools [data-tool],#sktools button,#pop_draw [data-mk]')].filter(b=>b.id!='skUndo').filter(b=>{const d=b.dataset;
      return ![...document.querySelectorAll('#keyTbl tr[data-id]')].some(r=>{const i=r.dataset.id,t=i.split(':')[1]||i;return [b.id,b.id.replace(/^b_/,''),d.tool,d.pop,d.sk,d.cn,d.mk].includes(t)||b.id.toLowerCase()=='b'+i})}).map(b=>b.outerHTML.slice(0,60))""")
    ok('Every ribbon, sketch and Draw button can have a shortcut',miss==[],miss); n=pg.locator('#keyTbl tr[data-id]').count(); ok('Number of commands',n>200,n)
    ok('No line without a name',J("[...document.querySelectorAll('#keyTbl tr[data-id]')].every(r=>r.cells[0].textContent.trim().length>0)"))
    pg.fill('#keyFind','section'); ok('Search finds Mặt cắt by its English name',J("[...document.querySelectorAll('#keyTbl tr[data-id]')].filter(r=>r.offsetParent).map(r=>r.dataset.id)")[:1]==['p:section'])
    if SHOT: pg.fill('#keyFind',''); pg.screenshot(path=SHOT+'/bang-phim-tat.png')
    ok('The panel fits in the window',J("(()=>{const r=document.getElementById('setdlg').getBoundingClientRect();return r.right<=innerWidth&&r.bottom<=innerHeight&&document.getElementById('keyBox').scrollWidth<=document.getElementById('keyBox').clientWidth})()"))
    # ---- mouse: defaults
    panel(False); pg.mouse.click(CX,CY); J("__mrt.S.sel.clear()"); pg.click('#bodyList .brow:not(.hd)'); key('Control+c'); key('Control+v'); ok('Copy and paste',nb()==2)
    btn('back'); ok('Back button: Undo',nb()==1); btn('forward'); ok('Forward button: Redo',nb()==2); ok('The page was not left',pg.url==url)
    key('Control+z'); ok('Ctrl+Z',nb()==1); key('Control+Shift+z'); ok('Ctrl+Shift+Z',nb()==2)
    key('f'); z0=zoom(); pg.mouse.move(CX,CY); pg.mouse.wheel(0,500); pg.wait_for_timeout(150); z1=zoom(); btn('middle'); ok('Middle click: Fit',abs(zoom()-z0)<1e-6 and z1!=z0)
    pg.mouse.wheel(0,500); pg.wait_for_timeout(150); z1=zoom(); t0=J("__mrt.cam().target.slice()"); btn('middle',dx=80); ok('Middle drag still pans, no Fit',zoom()==z1 and J("__mrt.cam().target")!=t0)
    # ---- mouse: own ones
    panel(); putm('p:dec','back'); ok('Back button given to Decimate, taken from Undo',val('p:dec',1)=='Nút Back' and val('undo',1)=='' and val('undo',0)=='Ctrl+Z')
    putm('p:explode','back',8); ok('Shift + Back',val('p:explode',1)=='Shift+Nút Back'); putm('hide','right',2); ok('Ctrl + right click',val('hide',1)=='Ctrl+Nút phải'); putm('zoomin','middle',1); ok('Alt + middle',val('zoomin',1)=='Alt+Nút giữa')
    pg.click(cell('t:dist',1)); r=pg.locator(cell('t:dist',1)).bounding_box(); cdp.send('Input.dispatchMouseEvent',dict(type='mouseWheel',x=r['x']+9,y=r['y']+8,deltaX=0,deltaY=-100,modifiers=1)); pg.wait_for_timeout(150); ok('Alt + wheel up',val('t:dist',1)=='Alt+Lăn lên')
    put('b:bShowAll',1,'Control+Alt+KeyD'); ok('A key in the mouse column (DPI button through G HUB)',val('b:bShowAll',1)=='Ctrl+Alt+D')
    put('b:bIsolate',0,'Alt+Digit3'); ok('A key moves from one command to another',val('b:bIsolate',0)=='Alt+3' and val('p:section',0)==''); put('p:section',0,'Alt+Digit3')
    put('s:poly',0,'Digit3'); ok('The same key in a sketch and in 3D',val('s:poly',0)=='3' and val('extrude',0)=='3')
    put('p:ext',0,'KeyK'); pg.click(cell('scale',0)); key('Backspace'); ok('Backspace clears',val('scale',0)=='')
    pg.fill('#keyFind',''); pg.click(cell('p:ext',0)); btn('back'); ok('Keyboard box does not take a mouse button; the 3D view is not touched',val('p:ext',0)=='K' and not on('#pop_dec')); key('Escape')
    panel(False)
    btn('back'); ok('Back button opens Decimate from the Home tab',J("document.body.classList.contains('tabMesh')") and pg.is_visible('#pop_dec')); btn('back'); ok('and closes it',not pg.is_visible('#pop_dec'))
    key('k'); ok('K: Extrude to plane',pg.is_visible('#pop_ext')); pg.click('#pop_ext .popx'); btn('back',8); ok('Shift + Back: Explode',on('#pop_explode')); btn('back',8)
    vis=lambda: J("__mrt.S.bodies.filter(b=>b.visible).length"); J("__mrt.S.sel.clear()"); pg.click('#bodyList .brow:not(.hd)'); a=vis(); btn('right',2); ok('Ctrl + right click hides, no menu',vis()==a-1 and not pg.is_visible('#ctx'),(a,vis())); key('Control+Alt+KeyD'); ok('Key of the DPI button: show all',vis()==2)
    btn('right'); ok('Plain right click: the menu as before',pg.is_visible('#ctx')); pg.keyboard.press('Escape')
    z=zoom(); btn('middle',1); ok('Alt + middle: zoom in',zoom()<z); z=zoom(); wheel(-100,1); ok('Alt + wheel up: Distance, no zoom',tool()=='dist' and zoom()==z); wheel(100,1); ok('Alt + wheel down is free: zooms',zoom()!=z); key('Escape')
    key('s'); ok('A cleared key does nothing',tool()=='select')
    # ---- typing is never taken for a shortcut
    pg.click('[data-tool=move]'); pg.fill('#mvX',''); pg.click('#mvX'); pg.keyboard.type('3'); ok('3 typed in a number box stays a number',pg.input_value('#mvX')=='3' and tool()=='move'); key('Escape'); J("document.activeElement.blur()"); key('Escape')
    # ---- kept after a reload
    pg.reload(); pg.wait_for_timeout(400); panel(); ok('Kept after a reload',[val('p:dec',1),val('p:ext',0),val('scale',0),val('extrude',0)]==['Nút Back','K','','3'])
    pg.click('#bEn'); ok('English names',val('p:dec',1)=='Back button'); pg.click('#bVi'); pg.click('#setReset'); ok('Back to defaults',[val('undo',1),val('p:dec',1),val('scale',0),val('p:section',0)]==['Nút Back','','S','Alt+3']); panel(False)
    # ---- sketch, Draw, Drawing
    key('Shift+S'); ok('Shift+S: Sketch',pg.is_visible('#skplane')); pg.click('#skplane [data-pl=top]'); pg.wait_for_timeout(500); sk=lambda: J("__mrt.S.sk&&__mrt.S.sk.tool")
    key('l'); ok('L in a sketch: Line',sk()=='line'); key('c'); ok('C: Circle',sk()=='circle'); pg.mouse.click(CX,CY); pg.mouse.click(CX+90,CY); pg.wait_for_timeout(150); ne=lambda: J("__mrt.S.sk.m?__mrt.S.sk.m.ents.length:-1"); e=ne(); btn('back'); ok('Back button in a sketch: takes the circle back',e==1 and ne()==0,(e,ne()))
    pg.mouse.click(CX,CY); pg.mouse.click(CX+90,CY); pg.click('#skOk'); pg.wait_for_timeout(300); key('3'); ok('3 after a sketch: the Extrude dialog',pg.is_visible('#fdlg') and pg.is_visible('#fExt')); pg.click('#fNo')
    pg.click('#rtabs [data-tab=home]'); pg.click('#bDraw'); key('r'); ok('R in Draw: rectangle',J("__mrt.draw().tool")=='rect'); pg.mouse.move(1000,400); pg.mouse.down(); pg.mouse.move(1100,480,steps=3); pg.mouse.up(); it=lambda: J("__mrt.draw().sh.items.length"); ok('drawn',it()==1); btn('back'); ok('Back button in Draw: undo',it()==0); btn('forward'); ok('Forward: redo',it()==1); key('3'); ok('3D shortcuts rest while drawing',not pg.is_visible('#fdlg')); key('Escape'); key('Escape')
    J("__mrt.S.bodies.length") or (pg.set_input_files('#file',TMP+'/a.stl'),pg.wait_for_timeout(600)); pg.click('#b_dws'); pg.wait_for_timeout(1500)
    sh=lambda: J("document.querySelectorAll('#dwsTabsS > *').length"); s0=sh(); key('Control+d'); pg.wait_for_timeout(500); ok('Ctrl+D in the Drawing: duplicate the sheet',sh()==s0+1,(s0,sh())); btn('back'); ok('Side button in the Drawing: still there',pg.is_visible('#dws') and pg.url==url); key('3'); ok('3D shortcuts rest in the Drawing',not pg.is_visible('#fdlg')); pg.click('#dwsBack')
    # ---- shortcuts of an older version
    J("localStorage.removeItem('mx.keys');localStorage.setItem('mrt_keys',JSON.stringify({move:'F',scale:'S',sketch:'Shift+S',extrude:'E',hide:'H'}))"); pg.reload(); pg.wait_for_timeout(400); panel()
    ok('Older own keys are kept, Extrude gets its new one',[val('move',0),val('hide',0),val('extrude',0),val('fit',0)]==['F','H','3',''],[val('move',0),val('hide',0),val('extrude',0),val('fit',0)])
    ok('No errors',errs==[],errs[:3]); br.close()
print('FAILED' if fails else 'ALL OK',fails); sys.exit(fails>0)
