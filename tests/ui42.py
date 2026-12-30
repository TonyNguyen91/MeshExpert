# Browser test (v1.8.1): SLC export in the format Voxeldance writes (the laser printer reads it):
# name.slc = closed part outlines, name_s.slc = support walls as 2-point lines.
# Run: python3 ui42.py <fixtures folder> [path to index.html]
import sys,os,struct,zipfile,io
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c)
def slc(d):
    i=d.find(b'\r\n\x1a'); hdr=d[:i].decode('latin1'); p=i+3; res=d[p:p+256]; p+=256; n=d[p]; p+=1; tab=[]
    for k in range(n): tab.append(struct.unpack('<4f',d[p:p+16])); p+=16
    L=[]
    while True:
        z,nb=struct.unpack('<fI',d[p:p+8]); p+=8
        if nb==0xFFFFFFFF: break
        bs=[]
        for _ in range(nb):
            nv,ng=struct.unpack('<II',d[p:p+8]); p+=8; bs.append((ng,struct.unpack('<%df'%(2*nv),d[p:p+8*nv]))); p+=8*nv
        L.append((z,bs))
    return hdr,res,tab,L,z,p==len(d)
def area(c): return sum(c[i]*c[i+3]-c[i+2]*c[i+1] for i in range(0,len(c)-2,2))/2
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True,accept_downloads=True); pg=ctx.new_page()
    pg.add_init_script('delete window.showDirectoryPicker')
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.32.0',pg.evaluate("document.getElementById('appVer').textContent")=='v1.32.0')
    pg.set_input_files('#file',[S+'/sla_bowl.stl']); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(300)
    pg.click('.popb[data-pop=sla]'); pg.wait_for_timeout(200)
    ok('SLC export section with a layer slider',pg.evaluate("slcTR.type=='range' && slcT.value=='0.1' && slcBeam.value=='0'"))
    pg.click('.slaTabs [data-t=plate]'); pg.fill('#slaLift','5'); pg.evaluate("__mrt.S.sel.add(__mrt.S.bodies[0])"); pg.click('#slaGoA'); pg.wait_for_timeout(1200)
    pg.evaluate("__mrt.S.sel.clear();__mrt.S.sel.add(__mrt.S.bodies[0])")
    pg.click('.slaTabs [data-t=slc]'); 
    with pg.expect_download() as d: pg.click('#slcGo')
    ok('No supports yet: the part file alone',d.value.suggested_filename=='sla_bowl.slc')
    pg.click('.slaTabs [data-t=sup]'); pg.click('#supGo'); pg.wait_for_function("/cột/.test(slaRes.textContent)",timeout=120000)
    ok('Support shown as surfaces with no thickness (one quad = 2 triangles per wall), walls kept',pg.evaluate("(()=>{const g=__mrt.S.bodies.find(b=>/^SLA_sup_/.test(b.name)).geo; return !!g.walls && g.walls.length==g.positions.length && g.indices.length*2==g.positions.length})()"))
    pg.evaluate("__mrt.S.sel.clear(); __mrt.S.sel.add(__mrt.S.bodies.find(b=>/^SLA_sup_/.test(b.name)))")
    with pg.expect_download() as d: pg.click('#bStl')
    import struct as st
    stl=open(d.value.path(),'rb').read(); nt=st.unpack('<I',stl[80:84])[0]; nw=pg.evaluate("__mrt.S.bodies.find(b=>/^SLA_sup_/.test(b.name)).geo.walls.length/12")
    ok('STL of the support: closed thin slabs (12 triangles per wall)',nt==12*nw,(nt,nw))
    pg.evaluate("__mrt.S.sel.clear(); __mrt.S.sel.add(__mrt.S.bodies.find(b=>b.name=='sla_bowl'))")
    pg.click('.slaTabs [data-t=slc]'); pg.fill('#slcPkg','TestPkg 1.0'); pg.dispatch_event('#slcPkg','change')
    with pg.expect_download() as d: pg.click('#slcGo')
    ok('Part + support: a zip of name.slc and name_s.slc',d.value.suggested_filename=='sla_bowl_slc.zip')
    z=zipfile.ZipFile(io.BytesIO(open(d.value.path(),'rb').read())); names=sorted(z.namelist())
    ok('Zip holds the two files',names==['sla_bowl.slc','sla_bowl_s.slc'],names)
    hp,rp,tp,LP,zp,endp=slc(z.read('sla_bowl.slc')); hs,rs,ts,LS,zs,ends=slc(z.read('sla_bowl_s.slc'))
    ok('Headers',hp.startswith('-SLCVER 2.0 -UNIT MM -TYPE PART -PACKAGE TestPkg 1.0 -EXTENTS ') and hs.startswith('-SLCVER 2.0 -UNIT MM -TYPE SUPPORT -PACKAGE TestPkg 1.0 -EXTENTS '),(hp,hs))
    ex=[float(v) for v in hp.split('-EXTENTS ')[1].replace(',',' ').split()]
    ok('Extents: 6 numbers, 12 decimals, part 5 mm off the plate',len(ex)==6 and abs(ex[4]-5)<1e-3 and all(len(v.split('.')[1])==12 for v in hp.split('-EXTENTS ')[1].replace(',',' ').split()),ex)
    ok('Reserved block: a space then zeros',rp[0]==32 and not any(rp[1:]) and rs[0]==32 and not any(rs[1:]))
    ok('Sampling table: one entry (lowest z, 0.1, 0, 0)',len(tp)==1 and abs(tp[0][0]-5)<1e-4 and abs(tp[0][1]-0.1)<1e-6 and tp[0][2]==0 and tp[0][3]==0 and abs(ts[0][0])<1e-6,(tp,ts))
    ok('Files end right after the end mark (z of last layer + 0.1, 0xFFFFFFFF)',endp and ends and abs(zp-LP[-1][0]-0.1)<1e-4 and abs(zs-LS[-1][0]-0.1)<1e-4)
    ok('Layers every 0.1 mm from the bottom',all(abs(LP[i+1][0]-LP[i][0]-0.1)<1e-4 for i in range(len(LP)-1)) and abs(LP[0][0]-5)<1e-4 and len(LP)==int((ex[5]-ex[4])/0.1+1e-6)+1,len(LP))
    pc=[c for _,bs in LP for _,c in bs]
    ok('Part: every outline closed, no gaps',all(c[0]==c[-2] and c[1]==c[-1] and len(c)>=8 for c in pc) and all(g==0 for _,bs in LP for g,_ in bs))
    ok('Part: outer outlines anticlockwise, holes clockwise (one outer per layer of the bowl wall)',all(sum(1 for _,c in bs if area(c)>0)>=1 and area(max(bs,key=lambda q:abs(area(q[1])))[1])>0 for _,bs in LP if bs))
    sc=[c for _,bs in LS for _,c in bs]
    ok('Support: 2-point lines only, from z = 0',len(sc)>1000 and all(len(c)==4 for c in sc) and abs(LS[0][0])<1e-6 and len(LS[0][1])>0,len(sc))
    import collections
    lens=collections.Counter(round(((c[2]-c[0])**2+(c[3]-c[1])**2)**0.5,2) for c in sc)
    ok('Support: diamond strips cut as 1.41 mm lines (1 mm strip at 45°), like Voxeldance',lens[1.41]>100,lens.most_common(4))
    # the columns stand on a regular grid: near the plate the walls of neighbouring columns meet end to end
    base=min(LS,key=lambda l:abs(l[0]-1.0))[1]
    longl=[((c[2]-c[0])**2+(c[3]-c[1])**2)**0.5 for _,c in base]
    ok('Foot grid: the walls of neighbouring cells joined into long unbroken lines (12 mm and more), like Voxeldance',sum(1 for x in longl if x>11.9)>=10 and max(longl)>30,(len(base),sorted(longl)[-5:]))
    mid=min(LS,key=lambda l:abs(l[0]-20))[1]
    ok('No line lies over another one (overlapping walls joined)',len(set((round(c[0],3),round(c[1],3),round(c[2],3),round(c[3],3)) for _,c in mid))==len(mid))
    ok('Package remembered',pg.evaluate("localStorage.getItem('mx.slcPkg')")=='TestPkg 1.0')
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
