# Browser test (v1.25.0): Draw (Capture > Draw, src/draw.js), painting on the 3D view.
# - button in the Capture group of Home; every tool leaves ink; the marks follow zoom and pan, the view does not turn
# - Copy Image takes the marks along while Draw is open, not after it is closed
# - eraser, fill, colour picker, text, select / move / delete, Undo / Redo; the shortcuts of the 3D view rest (Delete keeps the bodies)
# - every number has a slider; other session tabs have their own marks; marks of an earlier view can be brought back
# Run: python3 ui66.py <fixtures folder> [path to index.html] [folder for screenshots]
import sys,os,io,base64
from playwright.sync_api import sync_playwright
from PIL import Image
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); SHOT=sys.argv[3] if len(sys.argv)>3 else ''; fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c); sys.stdout.flush()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    for dpr in (1,1.5):
        cx=b.new_context(viewport={'width':1600,'height':900},device_scale_factor=dpr,offline=True); pg=cx.new_page(); J=pg.evaluate; pg.set_default_timeout(30000); print('--- screen scale',dpr)
        pg.add_init_script("window.clip=[];window.ClipboardItem=function(o){this.o=o};Object.defineProperty(navigator,'clipboard',{value:{write:async q=>{const f=new Uint8Array(await q[0].o['image/png'].arrayBuffer());let s='';for(let i=0;i<f.length;i+=8192)s+=String.fromCharCode.apply(null,f.subarray(i,i+8192));clip.push(btoa(s))}}})")
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.goto('file://'+os.path.abspath(PAGE)); ok('Version 1.25.0',J("document.getElementById('appVer').textContent")=='v1.25.0')
        pg.set_input_files('#file',[S+'/m_plate.stl',S+'/m_peg.stl']); pg.wait_for_function("__mrt.S.bodies.length==2"); pg.wait_for_timeout(400)
        ok('Button in the Capture group, beside Copy image',J("bDraw.closest('.rgrp')===bShot.closest('.rgrp')&&bShot.nextElementSibling===bDraw&&!!bDraw.offsetParent"))
        def copy(how='#bShot'):
            n=J("clip.length"); pg.click(how) if how[0]=='#' else pg.keyboard.press(how); pg.wait_for_function("(n)=>clip.length>n",arg=n)
            return Image.open(io.BytesIO(base64.b64decode(J("clip.at(-1)")))).convert('RGB')
        box=J("(()=>{const r=gl.getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()")
        def at(x,y): return (box[0]+x,box[1]+y)
        def drag(x0,y0,x1,y1,btn='left',n=6): pg.mouse.move(*at(x0,y0)); pg.mouse.down(button=btn); pg.mouse.move(*at(x1,y1),steps=n); pg.mouse.up(button=btn); pg.wait_for_timeout(60)
        def tool(t): pg.click('#pop_draw [data-mk=%s]'%t)
        def px(im,x,y): return im.getpixel((int(x*dpr),int(y*dpr)))
        def val(i,v): J("([i,v])=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}",[i,v])
        def red(q): return q[0]>200 and q[1]<90 and q[2]<90
        n=lambda: J("__mrt.draw().sh.items.length")
        plain=copy(); pg.click('#bDraw')
        ok('Draw is open, button lit',J("bDraw.classList.contains('on')&&!!pop_draw.offsetParent&&!!mk.offsetParent"))
        ok('Every number has a slider',J("[...document.querySelectorAll('#pop_draw input[type=number]')].every(n=>document.getElementById(n.id+'R').type=='range')"))
        R0=J("__mrt.cam().R"); X=700
        tool('pen'); val('mkW',8); drag(X,60,X+100,60); im=copy()
        ok('Pen: in the copied picture, at the same place',red(px(im,X+50,60)) and not red(px(plain,X+50,60)),px(im,X+50,60)); ok('Picture as large as the view',im.size==plain.size and im.size==(round(box[2]*dpr),round(box[3]*dpr)),im.size)
        tool('line'); drag(X,100,X+100,100); tool('arrow'); drag(X,140,X+100,140); tool('rect'); drag(X+140,60,X+240,120); tool('ell'); drag(X+280,60,X+380,120)
        im=copy('Control+c'); ok('Line, arrow, rectangle, ellipse',n()==5 and red(px(im,X+50,100)) and red(px(im,X+92,140)) and red(px(im,X+140,90)) and red(px(im,X+280,90)) and not red(px(im,X+190,90)),n())
        J("mkFill.click()"); tool('rect'); drag(X+420,60,X+480,120); im=copy(); ok('Filled rectangle',red(px(im,X+450,90)))
        tool('hl'); drag(X+140,160,X+240,160); q=px(copy(),X+190,160); ok('Highlighter lets the view through',q!=px(plain,X+190,160) and not red(q),q)
        tool('er'); drag(X+50,45,X+50,115); im=copy(); ok('Eraser: line and pen cut, the ends stay',not red(px(im,X+50,60)) and not red(px(im,X+50,100)) and red(px(im,X+5,60)) and red(px(im,X+95,100)))
        ok('Eraser shows the model again',px(im,X+50,60)==px(plain,X+50,60))
        k=n(); tool('text'); pg.mouse.click(*at(X+140,200)); pg.keyboard.type('Bo R3 delete'); pg.keyboard.press('Enter'); pg.keyboard.type('Ø12'); pg.keyboard.press('Control+Enter')
        im=copy(); c=sum(red(im.getpixel((x,y))) for x in range(int((X+140)*dpr),int((X+300)*dpr)) for y in range(int(185*dpr),int(245*dpr))); ok('Text, two lines',n()==k+1 and J("__mrt.draw().sh.items.at(-1).txt")=='Bo R3 delete\nØ12' and c>300*dpr*dpr,c)
        if SHOT and dpr==1: pg.screenshot(path=SHOT+'/cong-cu-ve.png')
        tool('fill'); pg.click('#mkPal [data-c="#22b14c"]'); pg.mouse.click(*at(X+190,75)); im=copy(); q=px(im,X+190,90); ok('Fill stays inside the rectangle',abs(q[0]-0x22)<3 and abs(q[1]-0xb1)<3 and px(im,X+260,90)==px(plain,X+260,90),q)
        tool('pick'); pg.mouse.click(*at(X+450,90)); ok('Colour picker, back to the tool before',J("__mrt.draw().c")=='#ff2d20' and J("__mrt.draw().tool")=='fill',J("__mrt.draw().c"))
        # select, move, delete, undo
        tool('sel'); k=n(); drag(X+450,90,X+450,290); im=copy(); ok('Select and move',red(px(im,X+450,290)) and not red(px(im,X+450,90)) and n()==k); ok('No selection frame in the picture',px(im,X+412,260)==px(plain,X+412,260))
        pg.keyboard.press('Delete'); ok('Delete takes the mark, not a body',n()==k-1 and J("__mrt.S.bodies.length")==2)
        pg.keyboard.press('Control+z'); pg.keyboard.press('Control+z'); im=copy(); ok('Undo twice: back in its place',n()==k and red(px(im,X+450,90)) and J("__mrt.S.bodies.length")==2)
        pg.keyboard.press('Control+y'); ok('Redo',red(px(copy(),X+450,290))); pg.keyboard.press('Control+z')
        pg.mouse.click(*at(X+5,60)); val('mkW',20); ok('Slider changes the selected mark',red(px(copy(),X+5,67))); pg.keyboard.press('Control+z'); ok('... in one Undo step',not red(px(copy(),X+5,67)))
        pg.mouse.dblclick(*at(X+150,205)); pg.keyboard.press('End'); pg.keyboard.type('!'); pg.keyboard.press('Escape'); ok('Double-click edits a text',J("__mrt.draw().sh.items.find(i=>i.t=='text').txt").count('!')==1)
        # navigation
        tool('pen'); pg.keyboard.press('ArrowLeft'); pg.keyboard.press('f'); tool('pen'); z=J("__mrt.cam().zoom"); drag(300,500,360,530,'middle'); im=copy(); ok('Pan: the marks come along',red(px(im,X+65,90)) and J("__mrt.cam().R")==R0,px(im,X+65,90)); drag(360,530,300,500,'right')
        pg.mouse.move(*at(X+5,60)); pg.mouse.wheel(0,-200); pg.wait_for_timeout(150); z1=J("__mrt.cam().zoom"); im=copy(); ok('Zoom about the pointer: the mark stays under it, larger',z1<z and red(px(im,X+5,60)) and red(px(im,X+5+4,60+3)),(z,z1))
        pg.mouse.wheel(0,200); pg.wait_for_timeout(150); ok('View not turned',J("__mrt.cam().R")==R0)
        # closing, session tabs, earlier view
        k=n(); pg.keyboard.press('Escape'); im=copy(); ok('Closed: plain picture again',not J("!!mk.offsetParent") and im.tobytes()==plain.tobytes() or not red(px(im,X+5,60)))
        pg.click('#bDraw'); ok('Same view: the marks are back',n()==k)
        J("bNew.click()"); pg.wait_for_timeout(300); ok('New session: Draw closes',not J("__mrt.draw().on")); pg.click('#bDraw'); ok('... with a clean sheet',n()==0); pg.keyboard.press('Escape')
        J("__mrt.tabGo(0)"); pg.wait_for_timeout(300); pg.click('#bDraw'); ok('First session: its marks',n()==k)
        pg.keyboard.press('Escape'); pg.click('#bIso'); pg.mouse.move(*at(300,600)); pg.mouse.down(button='right'); pg.mouse.move(*at(380,620),steps=4); pg.mouse.up(button='right'); pg.wait_for_timeout(200)
        pg.click('#bDraw'); pg.wait_for_timeout(100); ok('Turned view: clean sheet, the earlier marks on offer',n()==0 and J("!!mkPrev.offsetParent")); pg.click('#mkPrev'); pg.wait_for_timeout(200); im=copy(); ok('Brought back with their view',n()==k and max(abs(a-c) for a,c in zip(J("__mrt.cam().R"),R0))<1e-9 and red(px(im,X+5,60)))
        pg.click('#mkClear'); ok('Clear all',n()==0); pg.click('#mkUndo'); ok('... can be undone',n()==k)
        for lang in ('#bEn','#bVi'): pg.click(lang); ok('Dialog fits '+lang,J("(()=>{const c=pop_draw;return c.scrollWidth<=c.clientWidth&&c.scrollHeight<=c.clientHeight})()"))
        if SHOT and dpr==1: pg.screenshot(path=SHOT+'/mo-lai.png')
        pg.click('#b_dws'); pg.wait_for_timeout(500); ok('Drawing workspace: Draw closes',not J("__mrt.draw().on"))
        ok('No page errors',not errs,errs); cx.close()
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
