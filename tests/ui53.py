# Browser test (v1.16.0): check for updates / update from inside the app.
# - no network request until the button is pressed; offline -> gentle message
# - same version -> "latest"; newer version -> "Update now" writes the downloaded index.html over the picked file
#   (File System Access handle, kept in IndexedDB so the second update does not ask again)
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
srv={'ver':'1.18.1','up':True,'hits':[]}
NEW='<!DOCTYPE html>\n<html><head><meta charset="utf-8">\n<meta name="mx-version" content="9.1.0">\n</head><body>new</body></html>\n'
def handler(route):
    u=route.request.url; srv['hits'].append(u)
    if not srv['up']: return route.abort('internetdisconnected')
    h={'access-control-allow-origin':'*'}
    if u.startswith(RAW+'version.txt'): return route.fulfill(status=200,headers=h,content_type='text/plain',body=srv['ver']+'\n')
    if u.startswith(RAW+'index.html'): return route.fulfill(status=200,headers=h,content_type='text/plain',body=NEW)
    return route.fulfill(status=404,headers=h,body='')
FAKE_FSA="""(()=>{window.__wrote=[];window.__picks=0;
  const mk=()=>({kind:'file',name:'index.html',queryPermission:async()=>'granted',requestPermission:async()=>'granted',
    createWritable:async()=>{let parts=[];return {write:async b=>{parts.push(b)},close:async()=>{window.__wrote.push(await new Blob(parts).text())}}}});
  window.showSaveFilePicker=async()=>{window.__picks++;return mk()};
  // IndexedDB cannot keep this fake handle: keep it in memory instead
  const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(v,k){if(v&&v.createWritable){window.__kept=v;return put.call(this,1,k)}return put.call(this,v,k)};
  const get=IDBObjectStore.prototype.get;IDBObjectStore.prototype.get=function(k){const q=get.call(this,k);if(window.__kept)q.addEventListener('success',()=>{Object.defineProperty(q,'result',{value:window.__kept})});return q};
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
    ok('Version 1.18.1',J("document.getElementById('appVer').textContent")=='v1.18.1')
    ok('Version in the page head',J("document.querySelector('meta[name=mx-version]').content")=='1.18.1')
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
    # newer version: update writes the file
    srv['ver']='9.1.0'; pg.click('#updCheck'); pg.wait_for_timeout(800)
    ok('Newer: offered',('v9.1.0' in msg()) and vis('updNow'),msg())
    pg.click('#updNow'); pg.wait_for_function("window.__wrote.length==1",timeout=10000); pg.wait_for_timeout(300)
    ok('Update: file written',J("window.__wrote[0]")==NEW)
    ok('Update: done message + reload button',('9.1.0' in msg()) and vis('updReload') and not vis('updNow'),msg())
    ok('Update: file picked once',J("window.__picks")==1)
    pg.click('#updCheck'); pg.wait_for_timeout(800); pg.click('#updNow'); pg.wait_for_function("window.__wrote.length==2",timeout=10000)
    ok('Second update: same file, no new pick',J("window.__picks")==1)
    # bad download is refused
    NEW0=NEW; NEW='<html>not the app</html>'
    pg.click('#updCheck'); pg.wait_for_timeout(800); pg.click('#updNow'); pg.wait_for_timeout(1200)
    ok('Bad download refused',J("window.__wrote.length")==2 and 'MeshExpert' in msg(),msg())
    NEW=NEW0
    # English
    pg.click('#bEn'); pg.click('#updCheck'); pg.wait_for_timeout(800)
    ok('English message','New version' in msg(),msg())
    pg.click('#bVi')
    # click the version label also checks
    pg.click('#setClose'); n=len(srv['hits']); pg.click('#appVer'); pg.wait_for_timeout(800)
    ok('Version label: opens Settings and checks',vis('setdlg') and len(srv['hits'])==n+1)
    # browser without File System Access: download
    pg2=ctx.new_page(); pg2.add_init_script("delete window.showSaveFilePicker")
    pg2.goto('file://'+os.path.abspath(PAGE)); pg2.wait_for_timeout(1500)
    pg2.click('#bSet'); pg2.click('#updCheck'); pg2.wait_for_timeout(800)
    with pg2.expect_download() as dl: pg2.click('#updNow')
    d=dl.value; ok('No FSA: index.html downloaded',d.suggested_filename=='index.html' and open(d.path(),encoding='utf8').read()==NEW)
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS:',fails); sys.exit(1 if fails else 0)
