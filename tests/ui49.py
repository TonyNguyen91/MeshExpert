# Browser test (v1.16.0): Edges on a dense mesh seen from far no longer turn the body black: edges packed closer than a
# few pixels fade out (per vertex, from the mean length of its edges on screen). Edges panel: Fade dense edges and
# Darkness sliders, kept between sessions; it opens with the Edges toggle.
# Run: python3 ui49.py <any folder to write the test mesh in> [path to index.html]
import sys,os,struct,math
from playwright.sync_api import sync_playwright
D=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c)
# a dense sphere: 400 x 200 quads, about 160k triangles, radius 50 mm
def sphere(path,nu=400,nv=200,r=50.0):
    P=lambda i,j:(r*math.sin(math.pi*j/nv)*math.cos(2*math.pi*i/nu),r*math.sin(math.pi*j/nv)*math.sin(2*math.pi*i/nu),r*math.cos(math.pi*j/nv))
    T=[]
    for j in range(nv):
        for i in range(nu):
            a,b,c,d=P(i,j),P(i+1,j),P(i+1,j+1),P(i,j+1)
            if j>0: T.append((a,c,b))
            if j<nv-1: T.append((a,d,c))
    with open(path,'wb') as f:
        f.write(b'\0'*80+struct.pack('<I',len(T)))
        for t in T: f.write(struct.pack('<12fH',0,0,0,*t[0],*t[1],*t[2],0))
    return len(T)
stl=os.path.join(D,'dense_sphere.stl'); nt=sphere(stl)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1400,'height':900},offline=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.16.0',pg.evaluate("document.getElementById('appVer').textContent")=='v1.16.0')
    pg.set_input_files('#file',[stl]); pg.wait_for_function("__mrt.S.bodies.length==1",timeout=60000); pg.wait_for_timeout(300)
    # keep the drawing buffer readable: draw then read in the same task
    import io
    from PIL import Image
    # mean brightness of a 120 px square at the centre of the sphere, from a screenshot
    def lum(zoom):
        c=pg.evaluate("(z)=>new Promise(r=>{__mrt.cam().zoom=z;window.dispatchEvent(new Event('resize'));requestAnimationFrame(()=>requestAnimationFrame(()=>{const q=__mrt.project([0,0,0]),b=document.getElementById('gl').getBoundingClientRect();r([b.left+q[0],b.top+q[1]])}))})",zoom)
        im=Image.open(io.BytesIO(pg.screenshot(clip={'x':c[0]-60,'y':c[1]-60,'width':120,'height':120}))).convert('L')
        return sum(im.get_flattened_data() if hasattr(im,'get_flattened_data') else im.getdata())/(120*120)
    def shot(n): pg.screenshot(path=os.path.join(D,n))
    base=lum(150)
    ok('Panel closed while Edges is off',not pg.evaluate("document.getElementById('pop_wire').classList.contains('on')"))
    pg.click('label.tg:has(#cWire)'); pg.wait_for_timeout(100)
    ok('Edges on opens the Edges panel',pg.evaluate("document.getElementById('cWire').checked&&document.getElementById('pop_wire').classList.contains('on')"))
    ok('Panel has two sliders',pg.evaluate("['wFade','wDark'].every(k=>document.getElementById(k).type=='range')"))
    far=lum(150); shot('far_fade.png')
    ok('Far away: the body keeps most of its brightness (not black)',far>0.75*base,(round(far),round(base)))
    near=lum(8); shot('near.png')
    pg.click('label.tg:has(#cWire)'); pg.wait_for_timeout(50); baseN=lum(8); pg.click('label.tg:has(#cWire)'); pg.wait_for_timeout(50)
    ok('Close up: edges still drawn dark',near<0.97*baseN,(round(near),round(baseN)))
    # fade 0 = old look: far away the wireframe covers the body
    pg.fill('#wFade','0'); pg.dispatch_event('#wFade','input'); old=lum(150); shot('far_nofade.png')
    ok('Fade 0: dense edges darken the body as before',old<0.75*base,(round(old),round(base)))
    pg.fill('#wFade','60'); pg.dispatch_event('#wFade','input')
    pg.fill('#wDark','30'); pg.dispatch_event('#wDark','input'); light=lum(8)
    ok('Darkness 30%: edges lighter close up',light>near,(round(light),round(near)))
    ok('Settings saved',pg.evaluate("JSON.parse(localStorage.getItem('mx.wire')).fade==60&&JSON.parse(localStorage.getItem('mx.wire')).dark==30"))
    pg.reload(); pg.wait_for_timeout(300)
    ok('Settings restored after reload',pg.input_value('#wFade')=='60' and pg.input_value('#wDark')=='30')
    pg.evaluate("document.getElementById('wReset').click()")
    ok('Default button',pg.input_value('#wFade')=='40' and pg.input_value('#wDark')=='85')
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
