# Browser test (v1.30.1): exports go into one chosen folder and replace the files of the same name there (src/out.js).
# Real file handles (the browser's own private folder stands in for the picked one), page served as http://localhost.
# - asked for the folder once, kept after a reload; the folder button changes it; cancel = nothing exported
# - Drawing (this sheet, per sheet, all in one PDF), STL, ZIP, merged STL, SLC: a second export leaves one file, new content
# - two sheets of the same name in one export stay two files; other files in the folder are not touched
# - no permission: nothing written; folder deleted: asked again; file that cannot be written: message, old file kept
# Run: python3 ui71.py <fixtures folder> [path to index.html] [folder for screenshots]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[3] if len(sys.argv)>3 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
FAKE="""
window.__pick={n:0,name:'Ban ve',cancel:false};
window.showDirectoryPicker=async()=>{__pick.n++;if(__pick.cancel)throw new DOMException('','AbortError');return (await navigator.storage.getDirectory()).getDirectoryHandle(__pick.name,{create:true});};
window.__ls=async d=>{const r={},h=await (await navigator.storage.getDirectory()).getDirectoryHandle(d,{create:true});for await(const [n,f] of h.entries()){const x=await f.getFile();r[n]=[x.size,x.lastModified,await x.slice(0,5).text()];}return r;};
window.__put=async(d,n,t)=>{const h=await (await navigator.storage.getDirectory()).getDirectoryHandle(d,{create:true}),w=await (await h.getFileHandle(n,{create:true})).createWritable();await w.write(t);await w.close();};
"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},accept_downloads=True); ctx.add_init_script(FAKE); ctx.route('**/*',lambda r: r.fulfill(path=PAGE,content_type='text/html; charset=utf-8') if r.request.url=='http://localhost/index.html' else r.abort())
    pg=ctx.new_page(); pg.set_default_timeout(90000); J=pg.evaluate; errs=[]; dl=[]
    pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('download',lambda d: dl.append(d.suggested_filename)); pg.on('dialog',lambda d: d.accept())
    def go():
        pg.goto('http://localhost/index.html'); pg.wait_for_timeout(500)
        pg.set_input_files('#file',[S+'/block.stl',S+'/cyl.stl']); pg.wait_for_function("__mrt.S.bodies.length==2"); idle()
    def idle(): pg.wait_for_timeout(300); pg.wait_for_function("document.getElementById('busy').style.display!='flex'"); pg.wait_for_timeout(400)
    ls=lambda d='Ban ve': J("d=>__ls(d)",d)
    act=lambda a: (J("a=>{document.querySelector('#dwsRibbon button[data-act='+a+']').click()}",a),idle())
    msg=lambda: J("document.body.innerText")
    go(); ok('Version 1.30.1',pg.inner_text('#appVer')=='v1.30.1')
    J("()=>__put('Ban ve','keep.txt','mine')")
    J("()=>{__pick.cancel=true}"); J("bZip.click()"); idle(); ok('Picker cancelled: nothing written, nothing downloaded',list(ls())==['keep.txt'] and not dl)
    J("()=>{__pick.cancel=false;__pick.n=0}")
    # ---- 3D exports
    J("()=>{const S=__mrt.S;S.sel.clear();S.sel.add(S.bodies[0]);}")
    for x in ('bStl','bZip','bMerge'): J("i=>document.getElementById(i).click()",x); idle()
    a=ls(); ok('STL, ZIP, merged STL in the folder',sorted(a)==['block.stl','bodies.zip','keep.txt','merged.stl'],sorted(a))
    J("()=>__put('Ban ve','block.stl','old')"); J("()=>{const S=__mrt.S;S.sel.clear();S.sel.add(S.bodies[0]);bStl.click()}"); idle(); c=ls()
    ok('STL written over the old file, no "(1)"',sorted(c)==sorted(a) and c['block.stl'][0]==a['block.stl'][0],c['block.stl'])
    J("slcGo.click()"); idle(); J("slcGo.click()"); idle(); c=ls(); ok('SLC over itself',len([k for k in c if 'slc' in k])==1,sorted(c))
    ok('Folder asked for once',J("__pick.n")==1); ok('Folder name on the button',pg.inner_text('#bOut')=='Ban ve')
    if SHOT: pg.screenshot(path=SHOT+'/out_3d.png')
    # ---- Drawing
    pg.click('#b_dws'); pg.wait_for_timeout(1600); J("__mrt.dwAct('newSheet')"); pg.wait_for_timeout(1600)
    def dpi():
        for i in J("__mrt.dw().doc.sheets.map(s=>s.id)"):
            J("i=>{const n=[...document.querySelectorAll('#dwsTree .dwsNode')].find(e=>e.dataset.id==i||e.dataset.sheet==i);if(n)n.click();v6Dpi.value=100;v6Dpi.dispatchEvent(new Event('input',{bubbles:true}));v6Dpi.dispatchEvent(new Event('change',{bubbles:true}))}",i); pg.wait_for_timeout(300)
    dpi()
    names=J("__mrt.dw().doc.sheets.map(s=>s.name)"); cur=J("(d=>d.sheets.find(s=>s.id===d.active).name)(__mrt.dw().doc)")
    for n in (cur+'.pdf',cur+'.png'): J("n=>__put('Ban ve',n,'old')",n)
    n0=len(ls()); act('png'); act('pdf'); c=ls()
    ok('This Sheet: PNG and PDF over the old files',len(c)==n0 and 'PNG' in c[cur+'.png'][2] and c[cur+'.pdf'][2]=='%PDF-',{k:c[k] for k in (cur+'.png',cur+'.pdf')})
    ok('Told how many were replaced','ghi đè 1 file' in msg())
    act('eachPdf'); n1=ls(); act('eachPdf'); c=ls(); ok('Per Sheet twice: one file each, all written again',sorted(c)==sorted(n1) and all(n+'.pdf' in c and c[n+'.pdf'][1]>n1[n+'.pdf'][1] for n in names),sorted(c))
    act('pdfAll'); n1=ls(); act('pdfAll'); c=ls(); ok('All in 1 PDF twice: one file',sorted(c)==sorted(n1)); ok('Still asked only once, no downloads',J("__pick.n")==1 and not dl,dl)
    ok('Other files untouched',c['keep.txt'][2]=='mine')
    nm=J("()=>{const s=__mrt.dw().doc.sheets,o=s[1].name;s[1].name=s[0].name;return o}"); J("()=>{__pick.name='Hai'}")
    J("()=>document.querySelector('#dwsRibbon .outBtn button').click()"); pg.wait_for_timeout(400); act('eachPdf'); act('eachPdf'); c=ls('Hai')
    ok('Folder changed with the button; same-name sheets stay separate files',len(c)==len(names) and names[0]+' (2).pdf' in c,sorted(c))
    if SHOT:
        J("()=>{const t=[...document.querySelectorAll('#dwsTabs .rtab')].find(e=>/Xuất|Export/.test(e.textContent));if(t)t.click()}"); pg.wait_for_timeout(500); pg.screenshot(path=SHOT+'/out_drawing.png')
    # ---- after a reload
    go(); ok('Folder remembered after a reload',pg.inner_text('#bOut')=='Hai'); J("()=>{__pick.n=0}"); J("bMerge.click()"); idle(); ok('Written without asking again','merged.stl' in ls('Hai') and J("__pick.n")==0)
    # ---- trouble
    J("()=>{const P=FileSystemHandle.prototype;window.__q=[P.queryPermission,P.requestPermission];P.queryPermission=async()=>'prompt';P.requestPermission=async()=>'denied'}")
    t=ls('Hai')['merged.stl'][1]; J("bMerge.click()"); idle(); ok('Permission refused: not written, told so',ls('Hai')['merged.stl'][1]==t and 'Chưa được phép' in msg())
    J("()=>{const P=FileSystemHandle.prototype;P.requestPermission=async()=>{window.__asked=1;return 'granted'}}"); J("bMerge.click()"); idle(); ok('Permission given: written',J("window.__asked")==1 and ls('Hai')['merged.stl'][1]>t)
    J("()=>{const F=FileSystemFileHandle.prototype;window.__cw=F.createWritable;F.createWritable=async()=>{throw new DOMException('locked','NoModificationAllowedError')}}"); t=ls('Hai')['merged.stl']; J("bMerge.click()"); idle()
    ok('Locked file: message with its name, old file kept',pg.is_visible('#errBox') and 'merged.stl' in pg.inner_text('#msg') and ls('Hai')['merged.stl']==t,pg.inner_text('#msg')); J("()=>{FileSystemFileHandle.prototype.createWritable=__cw}"); pg.click('#errX')
    J("async()=>{await (await navigator.storage.getDirectory()).removeEntry('Hai',{recursive:true});__pick.name='Ba';__pick.n=0}"); J("bMerge.click()"); idle(); ok('Folder deleted: asked for again',J("__pick.n")==1 and list(ls('Ba'))==['merged.stl'],(J("__pick.n"),list(ls('Ba'))))
    pg.click('#bEn'); pg.wait_for_timeout(500); ok('English','Export folder' in pg.get_attribute('#bOut','title') and pg.inner_text('#bOut')=='Ba')
    ok('No page errors',not errs,errs); b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
