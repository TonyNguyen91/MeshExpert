# Browser test (v1.9.0): the feet on the plate are tied together into one woven net (solid bands, foot height, between
# neighbouring feet) instead of separate islands; the setting can be turned off and the drawing shows it.
# Run: python3 ui44.py <fixtures folder> [path to index.html]
import sys,os
from playwright.sync_api import sync_playwright
S=sys.argv[1]; PAGE=sys.argv[2] if len(sys.argv)>2 and sys.argv[2] else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','index.html'); fails=0
def ok(n,c,x=''):
    global fails
    print(('ok   ' if c else 'FAIL ')+n+('  '+str(x) if x!='' else '')); fails+=(not c)
# islands at plate level: the walls cut at half the foot height, touching cuts joined
ISL="""(()=>{const b=__mrt.S.bodies.find(b=>/^SLA_sup_/.test(b.name)), W=b.geo.walls, z=1, S=[];
 for(let q=0;q<W.length;q+=12){const P=[0,1,2,3].map(i=>[W[q+i*3],W[q+i*3+1],W[q+i*3+2]]), c=[];
  for(let i=0;i<4;i++){const a=P[i],d=P[(i+1)%4]; if((a[2]-z)*(d[2]-z)<0){const t=(z-a[2])/(d[2]-a[2]); c.push([a[0]+t*(d[0]-a[0]),a[1]+t*(d[1]-a[1])]);}}
  if(c.length==2) S.push(c);}
 const n=S.length, par=[...Array(n).keys()], f=x=>{while(par[x]!=x)x=par[x]=par[par[x]];return x;};
 const dseg=(p,a,b)=>{const vx=b[0]-a[0],vy=b[1]-a[1],l=vx*vx+vy*vy; let t=l?((p[0]-a[0])*vx+(p[1]-a[1])*vy)/l:0; t=Math.max(0,Math.min(1,t)); return Math.hypot(a[0]+t*vx-p[0],a[1]+t*vy-p[1]);};
 const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
 const hit=(A,B)=>{if(Math.min(dseg(A[0],B[0],B[1]),dseg(A[1],B[0],B[1]),dseg(B[0],A[0],A[1]),dseg(B[1],A[0],A[1]))<0.6)return true;
  return cr(A[0],A[1],B[0])*cr(A[0],A[1],B[1])<0 && cr(B[0],B[1],A[0])*cr(B[0],B[1],A[1])<0;};
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(f(i)!=f(j)&&hit(S[i],S[j]))par[f(i)]=f(j);
 return new Set(S.map((s,i)=>f(i))).size;})()"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':1600,'height':900},offline=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('file://'+os.path.abspath(PAGE))
    ok('Version 1.24.0',pg.evaluate("document.getElementById('appVer').textContent")=='v1.24.0')
    ok('Setting: link the feet (on, 12 mm) with a slider',pg.evaluate("supLinkOn.checked && supLinkD.value=='12' && supLinkDR.type=='range'"))
    pg.set_input_files('#file',[S+'/sla_bowl.stl']); pg.wait_for_function("__mrt.S.bodies.length==1"); pg.wait_for_timeout(300)
    pg.click('.popb[data-pop=sla]'); pg.wait_for_timeout(200)
    pg.click('.slaTabs [data-t=plate]'); pg.fill('#slaLift','5'); pg.evaluate("__mrt.S.sel.add(__mrt.S.bodies[0])"); pg.click('#slaGoA'); pg.wait_for_timeout(1200)
    pg.evaluate("__mrt.S.sel.clear();__mrt.S.sel.add(__mrt.S.bodies[0])")
    pg.click('.slaTabs [data-t=sup]')
    pg.uncheck('#supLinkOn'); pg.click('#supGo'); pg.wait_for_function("/cột/.test(slaRes.textContent)",timeout=120000); pg.wait_for_timeout(200)
    off=pg.evaluate(ISL); r0=pg.evaluate("slaRes.textContent")
    pg.evaluate("__mrt.S.sel.clear();__mrt.S.sel.add(__mrt.S.bodies.find(b=>b.name=='sla_bowl'))")
    pg.check('#supLinkOn'); pg.evaluate("slaRes.textContent=''"); pg.click('#supGo'); pg.wait_for_function("/cột/.test(slaRes.textContent)",timeout=120000); pg.wait_for_timeout(200)
    on=pg.evaluate(ISL); r1=pg.evaluate("slaRes.textContent")
    ok('Without links: the feet are separate islands',off>3,(off,r0))
    ok('With links: the feet form one net',on==1 and 'thanh nối chân' in r1,(on,r1))
    ok('Links stay on the plate, foot height',pg.evaluate("(()=>{const W=__mrt.S.bodies.find(b=>/^SLA_sup_/.test(b.name)).geo.walls; let m=0; for(let i=2;i<W.length;i+=3) m=Math.max(m,W[i]); return m>2})()"))
    pg.hover('#supLinkD'); pg.wait_for_timeout(150)
    ok('Drawing shows the link band',pg.evaluate("__mrt.S.sla.figK")=='link' and 'nối chân ≤ 12' in pg.evaluate("supFig.textContent"))
    ok('No page errors',not errs,errs)
    b.close()
print('FAILS',fails); sys.exit(1 if fails else 0)
