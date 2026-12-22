# Browser test (v1.21.1): session tabs under the 3D view (src/stabs.js).
# - each tab keeps its bodies, Undo / Redo, camera, section, measurements, sketches, Segment regions, SLA environment, drawing
# - new / open / same file twice / duplicate / rename / close (asks only when unsaved) / reorder / copy between tabs / width slider
# Run: python3 ui57.py <fixtures folder> [path to index.html] [folder for a screenshot]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[3] if len(sys.argv)>3 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
FAKE="""
window.__fs={files:{},open:[]};
function fakeHandle(name){return {name:name,kind:'file',isSameEntry:async h=>h.name===name,
  createWritable:async()=>{const parts=[];return {write:async b=>parts.push(b),close:async()=>{window.__fs.files[name]=new Blob(parts);}};},
  getFile:async()=>new File([window.__fs.files[name]],name)};}
window.showSaveFilePicker=async o=>{window.__fs.sug=o.suggestedName;return fakeHandle(window.__fs.nextName||o.suggestedName);};
window.showOpenFilePicker=async()=>window.__fs.open.map(fakeHandle);
"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True); ctx.add_init_script(FAKE); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    asked=[]; answer=[True]
    def dlg(d): asked.append(d.message); (d.accept if answer[0] else d.dismiss)()
    pg.on('dialog',dlg)
    J=pg.evaluate
    def idle(): pg.wait_for_function("document.getElementById('busy').style.display!='flex'"); pg.wait_for_timeout(150)
    def load(*f): n=J("__mrt.S.bodies.length"); pg.set_input_files('#file',[os.path.join(S,x) for x in f]); pg.wait_for_function("n=>__mrt.S.bodies.length>n",arg=n); idle()
    names=lambda: J("[...document.querySelectorAll('#sesTabs .dwsTab:not(.add) .nm')].map(e=>e.textContent)")
    on=lambda: J("document.querySelector('#sesTabs .on .nm').textContent")
    bod=lambda: J("__mrt.S.bodies.map(b=>b.name)")
    def tab(i): pg.click('#sesTabs .dwsTab:not(.add) >> nth=%d'%i,position={'x':14,'y':12}); pg.wait_for_timeout(120)
    pg.goto('file://'+os.path.abspath(PAGE)); pg.wait_for_timeout(300)
    ok('Version 1.21.1',pg.inner_text('#appVer')=='v1.21.1')
    q=J("(()=>{const a=sesBar.getBoundingClientRect(),m=main.getBoundingClientRect();return [a.top>=m.bottom-1,Math.round(innerHeight-a.bottom),a.width]})()")
    ok('Bar at the bottom, full width, one tab',q==[True,0,1600] and len(names())==1,(q,names()))
    # ---- tab 1: two bodies, a move (undo step), a section, a turned camera
    load('block.stl','cyl.stl')
    ok('An unnamed session shows its first body',names()==['block'],names())
    pg.click('#bSelAll'); pg.click('[data-tool=move]'); pg.fill('#mvX','40'); pg.click('#bMove'); idle()
    J("(()=>{const e=document.getElementById('secOn');e.checked=true;e.dispatchEvent(new Event('change'))})()"); pg.keyboard.press('Escape')
    pg.mouse.move(900,500); pg.mouse.down(button='right'); pg.mouse.move(980,560,steps=4); pg.mouse.up(button='right'); pg.wait_for_timeout(150); pg.keyboard.press('Escape')
    st=lambda: J("(()=>{const S=__mrt.S;return JSON.stringify([S.bodies.map(b=>[b.uid,b.matrix]),S.sec,[...S.sel].map(b=>b.uid),__mrt.project([10,0,0])])})()")
    s1=st(); u1=J("!document.getElementById('bUndo').disabled")
    # ---- tab 2
    pg.click('#sesTabs .add'); pg.wait_for_timeout(200)
    ok('+ opens an empty session and asks nothing',bod()==[] and len(names())==2 and not asked and J("bUndo.disabled && !secOn.checked"),(names(),asked))
    load('cshape.stl'); ok('Files go to the active tab',bod()==['cshape'])
    tab(0); s1b=st()
    ok('Back to tab 1: bodies, selection, section, camera as they were',s1b==s1 and u1,'' if s1b==s1 else (s1[-300:],s1b[-300:]))
    pg.click('#bUndo'); idle(); ok('Undo still works after the switch',abs(J("__mrt.S.bodies[0].matrix[12]"))<1e-9)
    pg.click('#bRedo'); idle(); ok('Redo too',abs(J("__mrt.S.bodies[0].matrix[12]")-40)<1e-9)
    # ---- copy between tabs
    J("(()=>{const S=__mrt.S;S.sel.clear();S.sel.add(S.bodies[1])})()"); pg.keyboard.press('Control+c'); pg.keyboard.press('Alt+PageDown'); pg.wait_for_timeout(150)
    ok('Alt+PageDown: next tab',on()=='cshape',on())
    pg.keyboard.press('Control+v'); idle(); ok('Ctrl+C in one tab, Ctrl+V in another',bod()==['cshape','cyl_copy'],bod())
    pg.keyboard.press('Alt+PageUp'); pg.wait_for_timeout(150); ok('Alt+PageUp: previous tab',on()=='block' and bod()==['block','cyl'])
    # ---- save, close, open
    J("__fs.nextName='one.mrtl'"); pg.click('#bSaveSes'); pg.wait_for_timeout(400); ok('A saved session takes the file name',names()[0]=='one' and pg.inner_text('#sesName')=='one.mrtl',names())
    tab(1); J("__fs.nextName='two.mrtl'"); pg.click('#bSaveSes'); pg.wait_for_timeout(400)
    pg.click('#sesTabs .on .tx'); pg.wait_for_timeout(150); ok('Closing a saved session does not ask',names()==['one'] and not asked and bod()==['block','cyl'],(names(),asked))
    J("__mrt.S.bodies[0].name='renamed'"); answer[0]=False; pg.click('#sesTabs .on .tx'); pg.wait_for_timeout(150)
    ok('Closing an unsaved one asks, Cancel keeps it',len(asked)==1 and names()==['one'] and bod()[0]=='renamed',asked)
    answer[0]=True; pg.click('#sesTabs .on .tx'); pg.wait_for_timeout(150); ok('Closing the last tab leaves an empty session',len(names())==1 and bod()==[])
    J("__fs.open=['one.mrtl','two.mrtl']"); pg.click('#bOpen'); pg.wait_for_function("__mrt.tabs().list.length==2"); idle()
    ok('Several session files open at once, one tab each',names()==['one','two'] and bod()==['cshape','cyl_copy'],(names(),bod()))
    J("__fs.open=['one.mrtl']"); pg.click('#bOpen'); pg.wait_for_function("document.querySelector('#sesTabs .on .nm').textContent=='one'"); idle(); ok('A file already open is brought to the front',len(names())==2 and bod()==['block','cyl'])
    J("__fs.files['bad.mrtl']=new Blob(['not a session file at all']);__fs.open=['bad.mrtl']"); pg.click('#bOpen'); pg.wait_for_timeout(500); idle()
    ok('A broken file leaves the tabs alone',names()==['one','two'] and on()=='one' and bod()==['block','cyl'] and pg.inner_text('#msg')!='',pg.inner_text('#msg')); errs[:]=[e for e in errs if 'mrtl' not in e]
    # ---- duplicate, rename, reorder, width
    pg.click('#sesDup'); pg.wait_for_function("__mrt.tabs().list.length==3"); idle(); ok('Duplicate: a copy next to it',names()==['one','one (2)','two'] and bod()==['block','cyl'],names())
    J("__mrt.S.bodies[0].matrix[12]=99"); tab(0); ok('The copy is independent',abs(J("__mrt.S.bodies[0].matrix[12]")-40)<1e-9)
    pg.dblclick('#sesTabs .dwsTab >> nth=1',position={'x':14,'y':12}); pg.keyboard.type('Vỏ trước'); pg.keyboard.press('Enter'); ok('Double-click renames',names()[1]=='Vỏ trước',names())
    J("__fs.nextName=''"); pg.click('#bSaveAs'); pg.wait_for_timeout(300); ok('Save as offers the tab name',J("__fs.sug")=='Vỏ trước.mrtl' and names()[1]=='Vỏ trước',J("__fs.sug"))
    pg.drag_and_drop('#sesTabs .dwsTab >> nth=2','#sesTabs .dwsTab >> nth=0'); pg.wait_for_timeout(150); ok('Drag a tab to reorder',names()==['two','one','Vỏ trước'],names())
    J("(()=>{sesW.value=220;sesW.dispatchEvent(new Event('input'))})()"); ok('Width slider',abs(J("document.querySelector('#sesTabs .dwsTab').offsetWidth")-220)<=1 and J("localStorage.getItem('mx.sesW')")=='220')
    pg.dblclick('#sesW'); ok('Double-click: default width',J("document.querySelector('#sesTabs .dwsTab').offsetWidth")==150)
    pg.click('#sesTabs .dwsTab >> nth=2',button='right'); pg.wait_for_timeout(100); ok('Right-click menu',J("ctx.style.display=='block' && ctx.querySelectorAll('div').length")==7); pg.keyboard.press('Escape'); J("ctx.style.display='none'")
    tab(1)
    # ---- drawing: sheets belong to the session
    pg.click('#b_dws'); pg.wait_for_timeout(1500); pg.click('#dwsTabsS .add'); pg.wait_for_timeout(500); n1=J("document.querySelectorAll('#dwsTabsS .dwsTab:not(.add)').length"); pg.click('#dwsBack')
    tab(0); pg.click('#b_dws'); pg.wait_for_timeout(1500); n2=J("document.querySelectorAll('#dwsTabsS .dwsTab:not(.add)').length"); pg.click('#dwsBack')
    tab(1); pg.click('#b_dws'); pg.wait_for_timeout(1000); n3=J("document.querySelectorAll('#dwsTabsS .dwsTab:not(.add)').length"); pg.click('#dwsBack'); ok('Each tab has its own sheets',(n1,n2,n3)==(3,2,3),(n1,n2,n3))
    # ---- SLA environment open in one tab
    J("document.querySelector('.popb[data-pop=sla]').click()"); pg.wait_for_timeout(300); a=J("document.body.classList.contains('sla-on')")
    tab(0); c1=J("document.body.classList.contains('sla-on')||pop_sla.classList.contains('on')"); m0=J("__mrt.S.bodies.length"); tab(1); c2=J("document.body.classList.contains('sla-on')&&pop_sla.classList.contains('on')")
    J("document.querySelector('.popb[data-pop=sla]').click()"); pg.wait_for_timeout(300); ok('SLA environment stays with its tab, and leaving it restores the model',a and not c1 and c2 and abs(J("__mrt.S.bodies[0].matrix[12]")-40)<1e-9,(a,c1,c2,J("__mrt.S.bodies[0].matrix[12]")))
    # ---- Segment regions
    pg.click('#sesTabs .add'); load('seg_part.stl'); pg.click('#bSelAll'); pg.click('#rtabs [data-tab=mesh]'); pg.click('#ribbon .mtb[data-pop=seg]'); pg.click('#segAuto'); pg.wait_for_function("__mrt.S.seg.labels"); idle(); r1=J("__mrt.S.seg.regs.length")
    tab(0); r0=J("__mrt.S.seg.labels===null && segMake.disabled"); k=J("[...document.querySelectorAll('#sesTabs .nm')].findIndex(e=>e.textContent=='seg_part')"); tab(k)
    ok('Segment regions stay with their tab',r0 and r1>1 and J("__mrt.S.seg.regs.length")==r1 and not J("segMake.disabled"),(r0,r1))
    # ---- graphics memory: closed tabs give their meshes back; the open one still draws
    J("window.__g=__mrt.S.bodies[0].geo"); pg.click('#sesTabs .on .tx'); pg.wait_for_timeout(200); ok('Closed tab: mesh off the graphics card',J("window.__g.gl===null"),asked[-1:])
    # ---- a sketch being drawn is kept when the tab changes; a busy app does not switch
    pg.click('#rtabs [data-tab=home]'); tab(0); n0=J("__mrt.S.sketches.length"); pg.click('#bSketch'); pg.wait_for_timeout(150)
    if pg.is_visible('#skplane'): pg.click('#skplane button >> nth=0'); pg.wait_for_timeout(150)
    if J("!!__mrt.S.sk"):
        J("(()=>{const m=__mrt.S.sk.m;m.pts.push([0,0],[20,0]);m.ents.push({t:'line',a:m.pts.length-2,b:m.pts.length-1})})()"); tab(1); q=J("__mrt.S.sk===null && sktools.style.display=='none'"); tab(0)
        ok('A sketch being drawn is kept',q and J("__mrt.S.sketches.length")==n0+1,(q,n0))
    else: ok('Sketch opened',False)
    ok('English labels',(pg.click('#bSet'),J("bEn.click()"),J("document.querySelector('#sesTabs .add').title"))[2]=='New session'); J("bVi.click()"); J("setClose.click()")
    if SHOT:
        tab(1); J("bHome.click()"); pg.wait_for_timeout(500); pg.screenshot(path=os.path.join(SHOT,'tab-session-3d.png'))
        J("document.documentElement.classList.add('light')"); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(SHOT,'light.png'),clip={'x':0,'y':700,'width':1600,'height':200})
    ok('No page errors',not errs,errs[:4])
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
