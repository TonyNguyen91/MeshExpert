# Browser test (v1.32.0): own materials in the Drawing (name + density typed by the user)
# Run: python3 ui70.py <fixtures folder> [path to index.html] [folder for pictures]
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
    def opn():
        pg.set_input_files('#file',[S+'/steps.stl',S+'/boss.stl',S+'/cyl.stl']); pg.wait_for_function("__mrt.S.bodies.length==3"); pg.wait_for_timeout(400)
    def dws():
        pg.click('#b_dws'); pg.wait_for_function("(__mrt.v6().nprev||0)>=1",timeout=60000); J("__mrt.dwType('exp')"); pg.wait_for_timeout(3000)
    pg.goto('file://'+os.path.abspath(PAGE)); ok('Version 1.32.0',J("document.getElementById('appVer').textContent")=='v1.32.0')
    opn(); dws()
    R='#dwsRibbon .rpage.on '; sel=R+'select[data-bind=v6PMat]'
    mats=lambda: J("__mrt.S.bodies.map(b=>[b.material,b.density])")
    opts=lambda: J("[...document.querySelector('%s').options].map(o=>o.textContent)"%sel)
    shown=lambda: pg.is_visible('#matdlg')
    def pick(ids): J("(()=>{const v=__mrt.v6();const i=%s.map(k=>__mrt.S.bodies[k].id);v.psels=i;v.psel=i[i.length-1];__mrt.v6Paint()})()"%ids)
    def click(i,mods=None,btn='left',dbl=False):
        q=J("(()=>{const v=__mrt.v6(),id=__mrt.S.bodies[%d].id,h=v.prev.hits.find(h=>h.kind==='label'&&h.id===id),r=__mrt.v6Scr(h.r);return [r.x+r.w/2,r.y+r.h/2]})()"%i)
        (pg.mouse.dblclick if dbl else pg.mouse.click)(q[0],q[1],**({} if dbl else {'button':btn})); pg.wait_for_timeout(500)
    # ---- + with nothing picked: only adds to the list
    pg.click(R+'[data-act=mats]'); ok('+ opens the dialog, no part: Save only',shown() and not pg.is_visible('#matSetB'))
    pg.click('#matSave'); ok('No name: refused',shown() and pg.inner_text('#matMsg')!='')
    pg.fill('#matN','ABS chống cháy <b>'); pg.fill('#matD','0'); pg.click('#matSave'); ok('Density 0: refused',shown() and pg.inner_text('#matMsg')!='')
    pg.fill('#matD','1.18'); r=int(pg.input_value('#matDR')); ok('Slider follows the number',500<r<700,r)
    J("(()=>{const e=document.getElementById('matDR');e.value=0;e.dispatchEvent(new Event('input'))})()"); lo=pg.input_value('#matD')
    J("(()=>{const e=document.getElementById('matDR');e.value=1000;e.dispatchEvent(new Event('input'))})()"); ok('Slider covers 0.01 to 25',(lo,pg.input_value('#matD'))==('0.01','25'))
    pg.fill('#matD','1.18'); pg.click('#matSave'); pg.wait_for_timeout(200)
    ok('Saved: in the list, bodies untouched',not shown() and 'ABS chống cháy <b> (1.18)' in opts() and mats()==[['',0]]*3,opts()[-3:])
    ok('Also in the material list of the 3D view',J("[...document.getElementById('mat').options].some(o=>o.textContent=='ABS chống cháy <b> (1.18)')"))
    # ---- pick a part, "+ New material" in the list
    click(0); ok('Part picked',J("__mrt.v6().psel===__mrt.S.bodies[0].id"))
    pg.select_option(sel,'+'); pg.wait_for_timeout(200); ok('+ New material… in the list opens the dialog',shown() and pg.is_visible('#matSetB'),pg.inner_text('#matSetB'))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(900); ok('Esc closes it, list back on the part\'s material',not shown() and pg.input_value(sel)=='' and mats()[0]==['',0],pg.input_value(sel))
    pg.select_option(sel,'+'); pg.fill('#matN','TPE Shore 60A'); pg.fill('#matD','0.89'); shot('hop-thoai.png'); pg.keyboard.press('Enter'); pg.wait_for_timeout(900)
    ok('Enter: saved and set on the part',not shown() and mats()[0]==['u:0.89:TPE Shore 60A',0.89] and pg.input_value(sel)=='u:0.89:TPE Shore 60A',mats())
    vol=J("__mrt.v6Totals()"); ok('Total Mass names it',len(vol)==1 and 'TPE Shore 60A' in vol[0],vol)
    # ---- several parts, from the right-click menu
    pick([1]); click(2); click(1,btn='right'); pg.locator('#ctx').get_by_text('Gán vật liệu').click(); pg.wait_for_timeout(200)
    ok('Right-click list: own materials + New material',pg.locator('#ctx').get_by_text('TPE Shore 60A').count()==1 and pg.locator('#ctx').get_by_text('Vật liệu mới').count()==1)
    pg.locator('#ctx').get_by_text('ABS chống cháy').click(); pg.wait_for_timeout(600)
    n=[m[0] for m in mats()].count('u:1.18:ABS chống cháy <b>'); ok('Set on the picked parts',n>=1 and mats()[0][1]==0.89,mats())
    ok('Total Mass: one line per material',len(J("__mrt.v6Totals()"))==2,J("__mrt.v6Totals()"))
    # ---- double-click editor
    J("__mrt.v6().edit=null"); click(2,dbl=True); ok('Editor open',pg.is_visible('#v6EdM'))
    if J("document.getElementById('v6EdT').offsetWidth>0"): pg.fill('#v6EdT','Truc_moi')
    pg.select_option('#v6EdM','+'); pg.wait_for_timeout(300); ok('Editor: + New material opens the dialog',shown() and not pg.is_visible('#v6Ed'))
    pg.fill('#matN','tpe shore 60a'); pg.click('#matSetB'); ok('Same name twice: refused',shown() and pg.inner_text('#matMsg')!='')
    pg.fill('#matN','Đồng thau'); pg.fill('#matD','8.5'); pg.click('#matSetB'); pg.wait_for_timeout(600); ok('Set from the editor',mats()[2]==['u:8.5:Đồng thau',8.5],mats())
    # ---- change a material: the bodies that use it follow, one undo step
    pick([]); J("__mrt.v6().psel=null"); pg.click(R+'[data-act=mats]'); pg.locator('#matList .licIt').filter(has_text='TPE').click()
    ok('Click fills the fields',(pg.input_value('#matN'),pg.input_value('#matD'))==('TPE Shore 60A','0.89')); pg.fill('#matD','0.95'); pg.click('#matSave'); pg.wait_for_timeout(300)
    ok('Changed density goes to the body',mats()[0]==['u:0.95:TPE Shore 60A',0.95] and not any('0.89' in o for o in opts()),mats()[0])
    # ---- delete: body keeps it
    pg.locator('#matList .matIt').filter(has_text='Đồng thau').locator('button').nth(1).click(); pg.wait_for_timeout(200)
    ok('Deleted from the list, the body keeps it',pg.locator('#matList .matIt').count()==2 and mats()[2][1]==8.5 and 'Đồng thau (8.5)' in opts())
    pg.click('#matX'); pg.wait_for_timeout(1500); shot('ban-ve.png')
    # ---- 3D: Properties, undo, session
    pg.click('#dwsBack'); pg.wait_for_timeout(400); J("(()=>{const s=__mrt.S;s.sel.clear();s.sel.add(s.bodies[0])})()")
    pg.click('#bUndo'); pg.wait_for_timeout(300); ok('Undo gives the old density back',mats()[0]==['u:0.89:TPE Shore 60A',0.89],mats()[0]); pg.click('#bRedo'); pg.wait_for_timeout(300)
    w=mats(); J("localStorage.removeItem('mx.mats')"); J("__mrt.sesRoundTrip()"); pg.wait_for_timeout(2500); ok('Kept in the session file',mats()==w,mats())
    J("localStorage.setItem('mx.mats',JSON.stringify([{n:'Gỗ',d:0.6},{n:5},null,{n:'x',d:-1}]))"); pg.reload(); pg.wait_for_timeout(1500); opn(); dws()
    ok('List kept after a reload, broken entries dropped',opts()[-3:]==['Gỗ (0.6)','Tùy chọn','+ Vật liệu mới…'],opts()[-4:])
    ok('No page errors',not errs,errs)
    b.close()
print('ALL OK' if not fails else 'FAILS %d'%fails)
sys.exit(1 if fails else 0)
