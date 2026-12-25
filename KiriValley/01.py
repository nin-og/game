import bpy as b,numpy as np,math,os
from math import *
from mathutils import Vector as V
s=b.context.scene
s.name='KIRI | Five passes'
for o in list(s.objects):b.data.objects.remove(o,do_unlink=True)
def col(n):
 if n in b.data.collections:return b.data.collections[n]
 c=b.data.collections.new(n);s.collection.children.link(c);return c
T,P,H,F,L,A=[col(n) for n in ['01_Terrain','02_Path_and_Shortcuts','03_Checkpoints_Hero','04_Jungle_and_Foliage','05_Lighting_and_Cameras','06_Animations']]
def link(c,n,d):
 o=b.data.objects.new(n,d);c.objects.link(o);return o
def mat(n,rgb):
 m=b.data.materials.new(n);m.diffuse_color=(*rgb,1);m.use_nodes=True
 bs(m).inputs[0].default_value=(*rgb,1);return m
def bs(m):return next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
def mesh(c,n,v,f,m):
 d=b.data.meshes.new(n);d.from_pydata(v,[],f);d.update();d.materials.append(m);return link(c,n,d)
def surface(c,n,rows,m):
 w=len(rows[0]);return mesh(c,n,[v for row in rows for v in row],[(i,i+1,i+1+w,i+w) for i in range(w*(len(rows)-1)) if (i+1)%w],m)
def box(c,n,pos,size,m,ang=0,bev=0):
 x,y,z=[a/2 for a in size]
 o=mesh(c,n,[(i*x,j*y,k*z) for k in [-1,1] for j in [-1,1] for i in [-1,1]],[(0,2,3,1),(4,5,7,6),(0,1,5,4),(1,3,7,5),(3,2,6,7),(2,0,4,6)],m)
 o.location=pos;o.rotation_euler.z=ang
 if bev:q=o.modifiers.new('Edge catch','BEVEL');q.width=bev;q.segments=2
 return o
def cam(n,pos,to,ortho=0,lens=35):
 d=b.data.cameras.new(n);o=link(L,n,d);o.location=pos;o.rotation_euler=(V(to)-V(pos)).to_track_quat('-Z','Y').to_euler();d.lens=lens;d.clip_end=2200
 if ortho:d.type='ORTHO';d.ortho_scale=ortho
 return o
def save(n):
 s.render.filepath=D+'frames/';b.ops.wm.save_as_mainfile(filepath=D+n+'.blend')
rock=mat('Grey slope',(.36,.39,.41));road=mat('Gold | ascent',(.96,.53,.09));cut=mat('Jade | bypass',(.02,.75,.58));water=mat('River',(.075,.25,.43));red=mat('CP',(.9,.055,.025))
routes=[[ (96,-215),(58,-188),(25,-185),(-25,-185),(-86,-174),(-152,-134),(-148,-90),(-102,-70),(-31,-48),(31,-48),(102,-62),(157,-18),(128,24),(63,55),(28,62),(-28,62),(-90,58),(-122,82),(-117,125),(-68,152),(-27,154),(28,154),(91,168),(122,200)],
[(-86,-174),(-119,-116),(-144,-102),(-149,-96),(-148,-90)],[(31,-48),(69,-9),(63,55)],[(-90,58),(-93,98),(-102,113),(-110,117),(-118,119),(-117,125)]]
def smooth(t):
 t=np.clip(t,0,1);return t*t*(3-2*t)
def elev(y):return .176*(y+216)+28*smooth((y-80)/45)+17*smooth((y-151)/49)
def rx(y):return 6*np.sin((y-62)*.041)
def river(y):return .14*(y+216)-4+23*smooth((y-100)/5)
check=[(0,-185),(-148,-90),(157,-18),(-117,125),(122,200)]
pads=[(-167,-83,15), (178,-15,16),(133,-26,10),(170,12,12),(-141,126,17),(122,220,18),(-48,121,12)]
N=481;Y,X=np.mgrid[-240:241,-240:241];dist=np.full(X.shape,999.)
def sample(path):
 p=np.array(path,float);q=[]
 for i in range(len(p)-1):
  a,d=p[i:i+2];u=(d-p[max(0,i-1)])/2;v=(p[min(len(p)-1,i+2)]-a)/2
  if abs(a[1]-d[1])<1:u[1]=v[1]=0
  for t in np.arange(0,1,1/80):q.append(a+(d-a)*t*t*(3-2*t)+u*t*(1-t)**2-v*t*t*(1-t))
 return np.array(q+[p[-1]])
paths=[sample(p) for p in routes]
def stamp(ds,x,y,r):
 i,j=round(x)+240,round(y)+240;sl=np.s_[max(j-22,0):j+23,max(i-22,0):i+23]
 ds[sl]=np.minimum(ds[sl],np.hypot(X[sl]-x,Y[sl]-y)-r)
for i,path in enumerate(paths):
 for x,y in path:stamp(dist,x,y,5 if not i else 2.3)
for x,y in check:stamp(dist,x,y,10)
for x,y,r in pads:stamp(dist,x,y,r)
Dg=abs(X-rx(Y))
rng=np.random.default_rng(46)
def noise(n):
 a=rng.normal(size=(n+1,n+1));u=(X+240)*n/480;v=(Y+240)*n/480;i=u.astype(int).clip(0,n-1);j=v.astype(int).clip(0,n-1);u=smooth(u-i);v=smooth(v-j)
 return (a[j,i]*(1-u)+a[j,i+1]*u)*(1-v)+(a[j+1,i]*(1-u)+a[j+1,i+1]*u)*v
relief=7*noise(9)+3*noise(22)+1.3*noise(50)+.47*noise(112)+.14*noise(215)
Z=elev(Y)+(relief+42*smooth((abs(X)-162)/78)+21*smooth((Y-188)/52)+9*np.sin(X*.042+Y*.018))*smooth(dist/17)
roadmask=np.full(X.shape,999.)
for i,path in enumerate(paths):
 for x,y in path:stamp(roadmask,x,y,5 if not i else 2.3)
for x,y,r in pads:Z=Z+(float(elev(y))-Z)*smooth((r+6-np.hypot(X-x,Y-y))/6)*smooth(roadmask/4)
# Spring pool under the stepping-stone traverse
pool=np.hypot((X-68)/16,(Y+4)/8)
Z-=1.3*(1-smooth((pool-.8)/.23))
Z=Z+(river(Y)-1.4-Z)*(1-smooth((Dg-6.4)/16))
def height(x,y):
 i,j=int(x+240),int(y+240);u=x+240-i;v=y+240-j
 return (Z[j,i]*(1-u)+Z[j,i+1]*u)*(1-v)+(Z[j+1,i]*(1-u)+Z[j+1,i+1]*u)*v
def grade(x,y):
 z=elev(y)
 for a in [-185,-48,62,154]:
  z=z+(elev(a)-z)*smooth((35-abs(x))/10)*smooth((9-abs(y-a))/4)
 return z
Z+=(grade(X,Y)-elev(Y))*smooth((Dg-12)/8)
terrain=surface(T,'480 m | sculpted watershed',np.stack([X,Y,Z],axis=2).tolist(),rock)
for p in terrain.data.polygons:p.use_smooth=True
stream=surface(T,'Kiri • headwaters',[[ (float(rx(y))+x,y,float(river(y))) for x in [-11,11]] for y in np.linspace(-240,240,1441)],water)
beds=[]
for i,q in enumerate(paths):
 n=['Main Checkpoint Spline','Bamboo ravine','Stepping stone ford','East cliff traverse'][i]
 d=b.data.curves.new(n,'CURVE');d.dimensions='3D';sp=d.splines.new('BEZIER');sp.bezier_points.add(len(q[::8])-1)
 for k,(x,y) in zip(sp.bezier_points,q[::8]):
  k.co=(x,y,grade(x,y)+.17+(2.84*(1-(x/25)**2) if not i and abs(x)<25 else 0));k.handle_left_type=k.handle_right_type='AUTO'
 link(P,n,d)
 rows=[]
 for (x,y),(dx,dy) in zip(q,np.gradient(q,axis=0)):
  a=atan2(dy,dx);w=4.3 if not i else 1.87
  rows.append([(x-j*sin(a),y+j*cos(a),float(grade(x-j*sin(a),y+j*cos(a)))+.18) for j in [-w,0,w]])
 beds.append(surface(P,n+' • tread',rows,road if not i else cut))
for i,(x,y) in enumerate(check):
 box(H,'Marker '+str(i+1),(x,y,elev(y)+6),(14,14,12),red)
top=cam('Plan',(0,0,800),(0,0,0),508);iso=cam('Axon',(394,-540,620),(0,0,56),686)
s.camera=top;s.render.resolution_percentage=100;s.render.resolution_x=s.render.resolution_y=800
s.render.fps=60;s.frame_start=1;s.frame_end=240
s.render.engine='BLENDER_WORKBENCH';sh=s.display.shading;sh.color_type='MATERIAL';sh.show_cavity=True;sh.show_shadows=True
def still(o,n):
 s.camera=o;s.render.filepath=D+n+'.png';b.ops.render.render(write_still=True)
if not globals().get('building'):still(top,'plan');still(iso,'axon');save('01_Blockout')
print([round(np.linalg.norm(np.diff(q,axis=0),axis=1).sum()) for q in paths])
