# Browser test (v1.23.0): check for updates / update from inside the app.
# - no network request until the button is pressed; offline -> gentle message
# - same version -> "latest"; newer version -> "the update writes the downloaded index.html over the picked file
#   (File System Access handle, kept in IndexedDB so the second update does not ask again), then the page reloads by itself
# - without File System Access the new index.html is downloaded
# The GitHub server is faked with page.route; no real network is used.
# Run: python3 ui53.py [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
PAGE=sys.argv[1] if len(sys.argv)>1 and sys.argv[1] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else ''));  fails+= (not c); sys.stdout.flush()
RAW='https://raw.githubusercontent.com/TonyNguyen91/MeshExpert/main/'
srv={'ver':'1.23.0','up':True,'hits':[]}
NEW='<!DOCTYPE html>\n<html><head><meta charset="utf-8">\n<meta name="mx-version" content="9.1.0">\n</head><body>new</body></html>\n'
def handler(route):
    u=route.request.url; srv['hits'].append(u)
    if not srv['up']: return route.abort('internetdisconnected')
    h={'access-control-allow-origin':'*'}
    if u.startswith(RAW+'version.txt'): return route.fulfill(status=200,headers=h,content_type='text/plain',body=srv['ver']+'\n')
    if u.startswith(RAW+'index.html'): return route.fulfill(status=200,headers=h,content_type='text/plain',body=NEW)
    return route.fulfill(status=404,headers=h,body='')
FAKE_FSA="""(()=>{const ss=sessionStorage,J=k=>JSON.parse(ss.getItem(k)||'0');
  window.__wrote=()=>JSON.parse(ss.getItem('wrote')||'[]');window.__picks=()=>J('picks');
  const mk=n=>({kind:'file',name:n,queryPermission:async()=>'granted',requestPermission:async()=>'granted',
    getFile:async()=>new File([n==='index.html'?'<!DOCTYPE html><title>MeshExpert v1</title>':'<html>x</html>'],n),
    createWritable:async()=>{let parts=[];return {write:async b=>{parts.push(b)},close:async()=>{const w=window.__wrote();w.push(await new Blob(parts).text());ss.setItem('wrote',JSON.stringify(w))}}}});
  window.showOpenFilePicker=async()=>{ss.setItem('picks',J('picks')+1);const n=ss.getItem('pickName')||'index.html';return [mk(n)]};
  // IndexedDB cannot keep this fake handle: remember its name in sessionStorage instead
  const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(v,k){if(v&&v.createWritable){ss.setItem('kept',v.name);return put.call(this,1,k)}return put.call(this,v,k)};
  const get=IDBObjectStore.prototype.get;IDBObjectStore.prototype.get=function(k){const q=get.call(this,k);const n=ss.getItem('kept');if(n)q.addEventListener('success',()=>{Object.defineProperty(q,'result',{value:mk(n)})});return q};
})()"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},accept_downloads=True); pg=ctx.new_page()
    ctx.route('**/*',lambda r: handler(r) if r.request.url.startswith('http') else r.continue_())
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.add_init_script(FAKE_FSA)
    pg.goto('file://'+os.path.abspath(PAGE)); pg.wait_for_timeout(1500)
    J=lambda e: pg.evaluate(e)
    msg=lambda: J("document.getElementById('updMsg').textContent")
    vis=lambda i: J("getComputedStyle(document.getElementById('%s')).display!=='none'"%i)
    ok('Version 1.23.0',J("document.getElementById('appVer').textContent")=='v1.23.0')
    ok('Version in the page head',J("document.querySelector('meta[name=mx-version]').content")=='1.23.0')
    ok('No network request when the app opens',not srv['hits'],srv['hits'])
    pg.click('#bSet'); pg.wait_for_timeout(200)
    ok('Button in Settings',vis('updCheck') and not vis('updNow'))
    # offline
    srv['up']=False; pg.click('#updCheck'); pg.wait_for_timeout(800)
    ok('Offline: gentle message',('mạng' in msg()) and not vis('updNow'),msg())
    srv['up']=True
    # same version
    pg.click('#updCheck'); pg.wait_for_timeout(800)
    ok('Same version: latest',('mới nhất' in msg()) and not vis('updNow'),msg())
    ok('Only version.txt fetched',all('version.txt' in h for h in srv['hits']),srv['hits'])
    # newer version: found -> written over the open file straight away -> page reloads by itself
    srv['ver']='9.1.0'; J("window.__mark=1")
    pg.click('#updCheck'); pg.wait_for_function("!window.__mark && window.__wrote && window.__wrote().length==1",timeout=15000); pg.wait_for_timeout(1200)
    ok('Update: file written, page reloaded by itself',J("window.__wrote()[0]")==NEW)
    ok('Update: file picked once',J("window.__picks()")==1)
    pg.click('#bSet'); pg.wait_for_timeout(200); J("window.__mark=1")
    pg.click('#updCheck'); pg.wait_for_function("!window.__mark && window.__wrote && window.__wrote().length==2",timeout=15000); pg.wait_for_timeout(1200)
    ok('Second update: same file, no new pick',J("window.__picks()")==1)
    # a different file is refused
    J("sessionStorage.removeItem('kept');sessionStorage.setItem('pickName','other.html')")
    pg.click('#bSet'); pg.wait_for_timeout(200); pg.click('#updCheck'); pg.wait_for_timeout(1500)
    ok('Other file refused (path shown)',J("window.__wrote().length")==2 and 'index.html' in msg() and vis('updNow'),msg())
    J("sessionStorage.setItem('pickName','index.html')"); J("sessionStorage.setItem('kept','index.html')")
    # bad download is refused
    NEW0=NEW; NEW='<html>not the app</html>'
    pg.click('#updCheck'); pg.wait_for_timeout(1500)
    ok('Bad download refused',J("window.__wrote().length")==2 and 'MeshExpert' in msg(),msg())
    NEW=NEW0
    # unsaved session: file written, but no reload until the user says so
    srv['ver']='9.1.0'; J("window.__mark=1")
    pg.set_input_files('#file',os.path.join(os.path.dirname(os.path.abspath(__file__)),'fixtures','steps.stl')); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(300)
    n0=J("window.__wrote().length"); pg.click('#updCheck'); pg.wait_for_function("window.__wrote().length==%d"%(n0+1),timeout=15000); pg.wait_for_timeout(1500)
    ok('Unsaved session: no automatic reload',J("window.__mark")==1 and J("__mrt.S.bodies.length")==1)
    ok('Unsaved session: warning + Reload button',('chưa lưu' in msg()) and ('steps' in msg()) and vis('updReload'),msg())
    pg.once('dialog',lambda d: d.dismiss()); pg.click('#updReload'); pg.wait_for_timeout(800)
    ok('Reload cancelled: session kept',J("window.__mark")==1 and J("__mrt.S.bodies.length")==1)
    pg.once('dialog',lambda d: d.accept()); pg.click('#updReload'); pg.wait_for_function("!window.__mark",timeout=15000); pg.wait_for_timeout(1200)
    ok('Reload confirmed: page reloaded',J("__mrt.S.bodies.length")==0)
    pg.click('#bSet'); pg.wait_for_timeout(200)
    # English
    srv['ver']='1.23.0'; pg.click('#bEn'); pg.click('#updCheck'); pg.wait_for_timeout(800)
    ok('English message','latest version' in msg(),msg())
    pg.click('#bVi')
    # click the version label also checks
    pg.click('#setClose'); n=len(srv['hits']); pg.click('#appVer'); pg.wait_for_timeout(800)
    ok('Version label: opens Settings and checks',vis('setdlg') and len(srv['hits'])==n+1)
    # browser without File System Access: download
    srv['ver']='9.1.0'
    pg2=ctx.new_page(); pg2.add_init_script("delete window.showOpenFilePicker")
    pg2.goto('file://'+os.path.abspath(PAGE)); pg2.wait_for_timeout(1500)
    pg2.click('#bSet')
    with pg2.expect_download() as dl: pg2.click('#updCheck')
    d=dl.value; ok('No FSA: index.html downloaded',d.suggested_filename=='index.html' and open(d.path(),encoding='utf8').read()==NEW)
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS:',fails); sys.exit(1 if fails else 0)
