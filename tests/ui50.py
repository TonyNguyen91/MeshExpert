# Browser test (v1.33.0): Drawing — sheet name written on the sheet (Drawing tab > Sheet Name).
# - one setting for every sheet (new sheets too, both drawing types), kept through a session save / open
# - corner top / bottom, left / right; bold, italic, black box (white letters), size slider; in PNG and PDF exports
# Run: python3 ui50.py <fixtures folder> [path to index.html]
import sys,os,zlib,re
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
    ok('Version 1.33.0',pg.evaluate("document.getElementById('appVer').textContent")=='v1.33.0')
    pg.set_input_files('#file',[S+'/steps.stl',S+'/boss.stl']); pg.wait_for_function("__mrt.S.bodies.length==2"); pg.wait_for_timeout(300)
    pg.click('#b_dws'); pg.wait_for_function("(__mrt.v6().nprev||0)>=1",timeout=60000); pg.wait_for_timeout(500)
    J=lambda e: pg.evaluate(e)
    tab=lambda i: (J("document.querySelectorAll('#dwsTabsS .dwsTab')[%d].click()"%i), pg.wait_for_timeout(900))
    def setv(k,v):
        J("(()=>{const e=document.getElementById('%s');if(e.type==='checkbox')e.checked=%s;else e.value='%s';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()"%(k,'true' if v is True else 'false' if v is False else 'null',v)); pg.wait_for_timeout(300)
    ok('Sheet Name group on both drawing types',J("[...document.querySelectorAll('#dwsRibbon .rpage.dwp')].map(p=>[...p.querySelectorAll('.rtitle')].some(t=>t.textContent=='Tên Sheet'))")==[True,True])
    ok('Off by default',J("document.getElementById('v6SnOn').checked")==False)
    J("document.querySelector('#dwsRibbon .rpage.on [data-chk=\"#v6SnOn\"]').click()"); pg.wait_for_timeout(500)
    ok('Ribbon Show switches it on',J("document.getElementById('v6SnOn').checked")==True)
    setv('v6Dpi','100'); pg.wait_for_timeout(1500)
    # dark pixels of the exported PNG in each corner quarter-strip (black box on)
    setv('v6SnH',True); setv('v6SnS','12')
    def corners(fw=0.12,fh=0.05):
        return J("""(([FW,FH])=>__mrt.v6Png().then(u=>new Promise(ok=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0);
          const W=im.width,H=im.height,w=Math.round(W*FW),h=Math.round(H*FH),cnt=(x,y)=>{const d=g.getImageData(x,y,w,h).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i+3]>200&&d[i]<40&&d[i+1]<40&&d[i+2]<40)n++;return n/(w*h)};
          ok({tl:cnt(0,0),tr:cnt(W-w,0),bl:cnt(0,H-h),br:cnt(W-w,H-h)})};im.src=u})))([%s,%s])"""%(fw,fh))
    res={}
    for pos in ['tl','tr','bl','br']:
        setv('v6SnPos',pos); res[pos]=corners()
    good=all(res[q][q]>0.05 and all(res[q][r]<0.02 for r in res[q] if r!=q) for q in res)
    ok('Black box in the chosen corner of the PNG',good,{q:round(res[q][q],3) for q in res})
    setv('v6SnH',False); setv('v6SnPos','tl')
    nb=corners(0.4,0.15)['tl']; setv('v6SnS','24'); nb2=corners(0.4,0.15)['tl']
    ok('No box: only letters; bigger size, more ink',0<nb<0.1 and nb2>nb,(round(nb,4),round(nb2,4)))
    setv('v6SnB',False); thin=corners(0.4,0.15)['tl']; setv('v6SnB',True)
    ok('Bold draws thicker letters',thin<nb2,(round(thin,4),round(nb2,4)))
    setv('v6SnI',True)
    setv('v6SnPos','br'); setv('v6SnH',True); setv('v6SnS','8')
    import base64; open('/tmp/ui50_sheet.png','wb').write(base64.b64decode(J("__mrt.v6Png()").split(',')[1])); pg.screenshot(path='/tmp/ui50_ui.png')
    tab(1)
    st=lambda: J("__mrt.dw().doc.sheets.map(s=>[s.work.cfg['6v'].v6SnOn,s.work.cfg.exp.v6SnOn,s.work.cfg['6v'].v6SnS,s.work.cfg.exp.v6SnI])")
    ok('Same setting on every sheet and both types',st()==[[True,True,'8',True],[True,True,'8',True]] and J("document.getElementById('v6SnOn').checked"),st())
    setv('v6SnS','9'); J("__mrt.dwAct('newSheet')"); pg.wait_for_timeout(800)
    ok('Change on another sheet reaches all, new sheet too',st()==[[True,True,'9',True]]*3,st())
    pdf=bytes(J("__mrt.dwPdf()"))
    def pdftext(b):
        out=b
        for m in re.finditer(rb'stream\r?\n(.*?)\r?\nendstream',b,re.S):
            try: out+=zlib.decompress(m.group(1))
            except Exception: pass
        return out
    name=J("__mrt.dw().doc.sheets[2].name")
    ok('Sheet name is vector text in the PDF',('('+name+')').encode() in pdftext(pdf),name)
    J("__mrt.sesRoundTrip()"); pg.wait_for_timeout(1500)
    ok('Kept through session save / open',st()==[[True,True,'9',True]]*3 and J("__mrt.dw().doc.sn.v6SnOn")==True,st())
    J("""(()=>{const d=JSON.parse(JSON.stringify(__mrt.dw().doc));delete d.sn;d.sheets.forEach(s=>{['6v','exp'].forEach(m=>{delete s.work.cfg[m].v6SnOn})});__mrt.dwLoad(d)})()"""); pg.wait_for_timeout(800)
    ok('Older document: sheet name off',J("__mrt.dw().doc.sheets.every(s=>s.work.cfg['6v'].v6SnOn===false)") and not J("document.getElementById('v6SnOn').checked"))
    ok('No page errors',not errs,errs)
    b.close()
print('ALL OK' if not fails else 'FAILS %d'%fails)
