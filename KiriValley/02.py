import bmesh
for o in list(H.objects):b.data.objects.remove(o,do_unlink=True)
wood=mat('Sugi | smoked cedar',(.19,.065,.028));ink=mat('Indigo glazed tile',(.039,.077,.11));gold=mat('Hammered brass',(.89,.47,.103));ver=mat('Vermilion lacquer',(.61,.055,.019));paper=mat('Washi • honey',(.98,.6,.21));stone=mat('River basalt',(.29,.32,.28));rope=mat('Rice straw',(.66,.44,.18));white=mat('Shide',(.94,.91,.74))
def batch():
 global vert,faces,indices,mats
 vert=[];faces=[];indices=[];mats=[]
def piece(v,f,m):
 i=len(vert);vert.extend(v)
 if m not in mats:mats.append(m)
 faces.extend([tuple(i+k for k in face) for face in f]);indices.extend([mats.index(m)]*len(f))
def finish(n,c=H,be=.035):
 o=mesh(c,n,vert,faces,mats[0])
 for m in mats[1:]:o.data.materials.append(m)
 o.data.polygons.foreach_set('material_index',indices)
 if be:
  md=o.modifiers.new('Hand dressed edges','BEVEL');md.width=be;md.segments=2;md.limit_method='ANGLE'
 return o
def beam(a,d,w,m,h=None,rounds=0,tip=1):
 a=V(a);d=V(d);z=(d-a).normalized();x=z.cross(V((0,0,1)) if abs(z.z)<.999 else V((0,1,0))).normalized();y=z.cross(x);h=h or w
 pts=[(cos(t*2*pi/rounds),sin(t*2*pi/rounds)) for t in range(rounds)] if rounds else [(-1,-1),(1,-1),(1,1),(-1,1)]
 n=len(pts)
 piece([p+scale*(x*i*w+y*j*h)*.5 for p,scale in [(a,1),(d,tip)] for i,j in pts],[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(k,(k+1)%n,(k+1)%n+n,k+n) for k in range(n)],m)
def slab(x,y,z,w,d,h,m):beam((x,y,z-h/2),(x,y,z+h/2),w,m,d)
def pole(x,y,z,r,h,m,tip=1,n=12):beam((x,y,z),(x,y,z+h),2*r,m,None,n,tip)
def strip(ps,r,m):
 for a,d in zip(ps,ps[1:]):beam(a,d,r,m,None,8)
def roof(x,y,z,r):
 # swept hip, upper gable and layered ridge courses
 for side in range(4):
  def pt(u,v):
   a=side*pi/2;w=r*(1-.57*v) if side%2==0 else r*(1-v)
   d=r*(1-v) if side%2==0 else r*(1-.57*v)
   return (x+u*w*cos(a)+d*sin(a),y+u*w*sin(a)-d*cos(a),z+r*(.34*v+.24*v*v+.147*abs(u)**3*(1-v)**2))
  for j in range(8):
   for i in range(16):
    u=i/8-1;v=j/8
    piece([pt(u,v),pt(u+.125,v),pt(u+.125,v+.125),pt(u,v+.125)],[(0,1,2,3)],ink)
  for i in range(17):
   u=i/8-1
   strip([pt(u,v/4) for v in range(5)],r*(.027 if i%16==0 else .012),gold if i==0 else ink)
  strip([pt(i/8-1,0) for i in range(17)],r*.041,ver)
  strip([(a,d,e-.17) for a,d,e in [pt(i/8-1,0) for i in range(17)]],r*.025,gold)
 beam((x-r*.51,y,z+.59*r),(x+r*.51,y,z+.59*r),.32,ink)
def light(x,y,z,power=140):
 d=b.data.lights.new('Amber','POINT');d.color=(1,.36,.092);d.energy=power;d.shadow_soft_size=.56;o=link(L,'Lantern glow',d);o.location=x,y,z
def house(name,x,y,r,tiers=1):
 batch();z=float(elev(y));f=z+1.4
 slab(x,y,z-.8,r*1.64,r*1.64,4,stone)
 for i in range(6):slab(x,y-r*.82-i*.54,f-.28*i-1.29,r*.84,.65,2.15,stone)
 for k in range(tiers):
  a=r*(.88**k);h=a*.58
  slab(x,y,f,a*1.69,a*1.69,.48,wood)
  slab(x,y,f+h*.49,a*1.06,a*1.06,h*.94,paper)
  for e in [-1,1]:
   for j in range(-3,4):
    for u,v in [(e*.56,j*.18),(j*.18,e*.56)]:
     pole(x+a*u,y+a*v,f,.021*a,h,ver)
     slab(x+a*u,y+a*v,f+h-.3,.78,.78,.48,wood)
   for j in range(-9,10):
    for u,v in [(e*.534,j*.058),(j*.058,e*.534)]:
     slab(x+a*u,y+a*v,f+.5*h,.065,.065,h,wood)
   for dh in [.19,.73,.95]:
    for w,d in [(1,.03),(.03,1)]:
     slab(x+e*a*.54*(1-w),y+e*a*.54*(1-d),f+dh*h,a*w*1.34,a*d*1.34,.17,wood)
   for j in range(-5,6):
    for u,v in [(e*.78,j*.15),(j*.15,e*.78)]:
     if k or v>-.77 or abs(u)>.36:pole(x+a*u,y+a*v,f,.061,1.1,ver)
   for j in [.55,1.04]:
    slab(x+e*a*.78,y,f+j,.12,a*1.56,.12,ver)
    if k or e>0:slab(x,y+e*a*.78,f+j,a*1.56,.12,.12,ver)
   beam((x-a*.83,y+e*a*.58,f+h),(x+a*.83,y+e*a*.58,f+h),.44,ver)
   beam((x+e*a*.58,y-a*.83,f+h),(x+e*a*.58,y+a*.83,f+h),.44,ver)
  roof(x,y,f+h+.17,a);light(x,y-.68*a,f+h*.55,310)
  f+=a*.98
 if tiers>1:
  pole(x,y,f, .24,7,gold,.07)
  for k in range(9):pole(x,y,f+1+k*.48,1-.076*k,.21,gold,.74)
 return finish(name)
for args in [('02 • Moss temple',-167,-83,9),('03 • Tea pavilion',178,-15,9),('03 • Inn',133,-26,7),('03 • Bath',170,12,7),('04 • Monastery',-141,126,10,2),('05 • Five skies',122,220,12,5),('04 • Hermitage',-48,121,6)]:house(*args)
# sculpted abutments, planks and pierced parapets
def trim(o,pred):
 bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.delete(bm,geom=[p for p in bm.faces if pred(p.calc_center_median())],context='FACES');bm.to_mesh(o.data);bm.free()
cross=[-185,-48,62,154]
trim(beds[0],lambda p:any(abs(p.y-y)<5 and abs(p.x)<24.55 for y in cross))
for y in cross:
 batch()
 def arch(x):return elev(y)+.21+2.8*(1-(x/25)**2)
 for i in range(80):
  x=(i-39.5)*.625;slab(x,y,arch(x)-.15,.63,9.3,.3,wood)
 for e in [-1,1]:
  for x in range(-25,26,2):pole(x,y+e*4.32,arch(x)-.42,.125,2.03,ver);pole(x,y+e*4.32,arch(x)+1.58,.17,.2,gold,.34)
  for z in [-.52,.48,1.38]:
   strip([(x,y+e*4.32,arch(x)+z) for x in range(-25,26,2)],.21 if z>0 else .84,ver if z>0 else wood)
  for x in [-18,18]:
   low=height(x,y+e*4)-1
   pole(x,y+e*4,low,.62,arch(x)-low,stone)
 finish('Taiko • '+str(y),P)
trim(beds[2],lambda p:-11<p.y<3)
batch()
for i in range(10):
 y=-11+i*1.55;x=np.interp(y,paths[2][:,1],paths[2][:,0])
 pole(x+.34*sin(i*2),y,elev(y)-1.8,1.05,2.06,stone,.92,8)
finish('Stepping stones',P,.085)
poolwater=surface(T,'Spring',[[ (x,y,elev(y)-.45) for x in [51,85]] for y in [-13,5]],water)
q=paths[0][16*80:19*80]
batch()
for y in np.arange(81,124,.56):
 x=np.interp(y,q[:,1],q[:,0]);slab(x,y,elev(y)-.2,9.3,.585,1.58,stone)
finish('108 bells • pilgrim stairs',P)
ropes=[]
def gate(x,y,z,a,num):
 batch()
 for e in [-1,1]:
  pole(e*5,0,-1.6,.77,3.25,stone,.9)
  beam((e*5,0,1.1),(e*4.5,0,10),.93,ver,None,16,.81)
  pole(e*5,0,1.4,.54,.35,gold)
 for h in [7.3,9.32]:slab(0,0,h,13.4,.74,.57,ver)
 slab(0,0,8.37,1.5,.53,2,ink)
 for i in range(-9,9):
  for h,w,m in [(9.93,1.5,ink),(9.58,1.14,ver)]:
   beam((i,0,h+.94*(i/9)**4),(i+1,0,h+.94*((i+1)/9)**4),w,m,.41)
 o=finish('CP %02d | torii'%num);o.location=(x,y,z);o.rotation_euler.z=a
 batch()
 for j in range(3):strip([(i/5,.1*cos(i+j*2.094),5.8+1.2*(i/24)**2+.1*sin(i+j*2.094)) for i in range(-24,25)],.132,rope)
 for i in range(-3,4):
  h=5.8+1.2*(i/4.8)**2
  for k in range(4):slab(i+.1*(k%2),0,h-.21*k,.24,.06,.25,white)
 r=finish('Shimenawa',A,0);r.parent=o;ropes.append(r)
for i,(x,y) in enumerate(check):
 gate(x,y,float(elev(y))+(3 if not i else .06),[pi/2,-.6,-.22,-.52,-.75][i],i+1)
batch()
for x,y,r in pads[1:4]:
 for j in range(4):
  for i in range(-5,6):slab(x+(i+.48*(j%2))*1.91,y-8,elev(y)-j*.68+.31,1.89,.96,.66,stone)
 for i in range(22):slab(x-9+i*.85,y-9,elev(y)+.69,.84,3,.25,wood)
finish('Tea terraces | ashlar and boardwalk')
for x,y in [(-83,-160),(37,-35),(-97,72),(92,181)]:
 batch();z=height(x,y);pole(x,y,z-1,1.23,2.4,stone,.84,6);slab(x,y,z+2,.95,1,1.4,wood);slab(x,y-.51,z+2,.65,.07,.82,paper);roof(x,y,z+2.73,1.56);finish('Hokora | wayfinder')
for j in range(25,1850,53):
 x,y=paths[0][j];dx,dy=paths[0][j+1]-paths[0][j];a=atan2(dy,dx)
 if abs(x)<29:continue
 for e in [-1,1]:
  u=x+e*5.64*sin(a);v=y-e*5.64*cos(a)
  if min(np.linalg.norm(q-[u,v],axis=1).min() for q in paths[1:])<3.4:continue
  z=height(u,v);batch()
  for h,r,l,t,m in [(-.35,.74,.67,.76,stone),(.3,.33,1.12,.8,stone),(1.4,.68,.28,.74,stone),(1.67,.415,.72,1,paper),(2.38,.83,.53,.19,ink),(2.9,.18,.38,.13,gold)]:pole(u,v,z+h,r,l,m,t,6)
  for k in range(6):pole(u+.405*cos(k*pi/3),v+.405*sin(k*pi/3),z+1.65,.044,.78,wood,1,6)
  finish('Tōrō',H,.022);light(u,v,z+2.14,84)
for o in beds:
 mod=o.modifiers.new('Packed shoulders','SOLIDIFY');mod.thickness=.68;mod.offset=1
for i in range(6):
 x=122;y=201+i*1.7
 batch();slab(x,y,elev(y)-.12,6.2,1.78,.66,stone);finish('Summit court')
print(len(s.objects))
