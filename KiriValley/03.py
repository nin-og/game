library=col('Assets_Library');library.hide_render=True;library.hide_viewport=True
leaf=mat('Bamboo • jade',(.112,.291,.052));pine=mat('Cryptomeria',(.023,.123,.081));maple=mat('Momiji',(.72,.082,.013));moss=mat('Velvet moss',(.116,.214,.038));bark=mat('Bark',(.117,.047,.019));reed=mat('Culm',(.22,.356,.065));foam=mat('Pearl spray',(.71,.91,.87))
# Recess water into the slope between the bypass and stair.
canyon=smooth((6.0-abs(X+110))/2)*smooth((Y-89)/6)*smooth((113-Y)/6)
Z+=((elev(Y)-.87)-Z)*smooth((7-abs(X+110))/3)*smooth((Y-83)/5)*smooth((117-Y)/5)
coords=np.stack([X,Y,Z],axis=2).astype('f').ravel();terrain.data.vertices.foreach_set('co',coords);terrain.data.update()
def cascade(x,y):
 return elev(y)-.34+.083*sin(2*x+.5*y)
fall=surface(T,'Silk Falls • stair cascade',[[ (x,y,cascade(x,y)) for x in np.linspace(-114.95,-105.05,38)] for y in np.linspace(85,115,120)],water)
rand=np.random.default_rng(761)
def blob(pos,r,m,rough=.19):
 v=[];f=[];n=9
 for j in range(6):
  a=(j/5-.5)*pi
  for k in range(n):
   t=(k+j*.37)*2*pi/n
   v.append(V(pos)+V((r[0]*cos(a)*cos(t),r[1]*cos(a)*sin(t),r[2]*sin(a)))*rand.uniform(1-rough,1+rough))
   if j:
    i=(j-1)*n+k;l=(j-1)*n+(k+1)%n;f.append((i,l,l+n,i+n))
 piece(v,f,m)
batch()
for e in [-1,1]:
 for j in range(28):
  y=86+j; x=-110+e*rand.uniform(4.45,5.5)
  blob((x,y,height(x,y)-.4),(1.41,1.77,rand.uniform(1,2.9)),stone)
  if j%3==1:blob((x,y,height(x,y)+.63),(1.31,1.6,.74),moss)
for j in range(170):
 x=rand.uniform(-114,-106);y=rand.uniform(87,113)
 blob((x,y,cascade(x,y)),(.065,.23,.24),foam)
finish('Waterfall • fractured banks',T,0)
def blade(p,a,l,w,h,m):
 p=V(p);u=V((cos(a),sin(a),0));v=V((-sin(a),cos(a),0));k=V((0,0,h))
 piece([p,p+u*l*.38+v*w+k*.81,p+u*l*.54+k,p+u*l*.38-v*w+k*.81,p+u*l+k*.57],[(0,2,1),(0,3,2),(1,2,4),(2,3,4)],m)
assets=[]
def asset(n):
 o=finish(n,library,0);assets.append(o)
for variant in [0,1]:
 batch()
 for j in range(3):
  ht=rand.uniform(8,15);p=V((j*.52-.48,j%2-.5,-.48));step=V((.05*sin(j+variant),.07*cos(j),ht/14))
  for k in range(14):
   beam(p,p+step,.17,reed,None,7,.91);p=p+step
   pole(*p,.108,.07,leaf,.94,7)
   if k>5 and k%2:
    a=k*2.4+j;end=p+V((1.1*cos(a),1.1*sin(a),.83));beam(p,end,.048,reed,None,5,.4)
    for t in range(10):blade(end.lerp(p,t*.071),a+(-1)**t*.95,.85,.105,.38,leaf if t%3 else moss)
 asset('Phyllostachys '+str(variant))
batch()
for j in range(12):
 a=j*2.4;l=rand.uniform(.61,1.32)
 for k in range(1,10):
  t=k/10;p=(l*t*cos(a),l*t*sin(a),l*(1.8*t-1.25*t*t)-.04)
  for e in [-1,1]:blade(p,a+e*1.17,(1-t)*.39,.06,.077,leaf if j%3 else pine)
asset('Sword fern')
for j in range(2):
 batch();blob((0,0,-.18),(2.36,1.74,1.93+j),stone,.31);blob((0,0,1.18+j*.68),(1.86,1.49,.71),moss,.31)
 asset('Schist '+str(j))
for j in range(2):
 batch();strip([(0,0,-1),(.5,0,2),(-.26,.18,4),(.58,0,6),(0,0,8+j*3)],.55,bark)
 for k in range(15):
  a=k*2.4;z=3+k*(.33+j*.19);r=(3.6 if not j else 2.7)*(1-k/22)
  end=V((r*cos(a),r*sin(a),z+1.42))
  strip([(0,0,z),(.65*end.x,.65*end.y,z+.6),end],.18,bark)
  blob(end,(1.95,1.68,.88),pine if j else maple,.32)
  for i in range(28):
   t=i*2.4;blade(end+V((1.54*cos(t),1.45*sin(t),.48*sin(i*7))),t,.9,.33,.43,(pine if i%3 else moss) if j else maple)
 asset(['Maple','Black pine'][j])
# Zoning, slope and structure reservations. Each scatter point is a terrain vertex.
slope=np.hypot(*np.gradient(Z));biome=noise(13)
allow=(dist>4.9)&(Dg>12)&(pool>1.53)&(abs(X)<232)&(abs(Y)<233)
allow&=~((abs(X+106)<22)&(Y>65)&(Y<117))
b.context.view_layer.update()
for o in H.objects:
 if o.name.startswith(('Hokora','Tōrō')):continue
 bounds=[o.matrix_world@V(v) for v in o.bound_box]
 xs=[p.x for p in bounds];ys=[p.y for p in bounds]
 allow&=~((X>min(xs)-5)&(X<max(xs)+5)&(Y>min(ys)-5)&(Y<max(ys)+5))
for a,d in [(-83,-160),(37,-35),(-97,72),(92,181)]:allow&=(X-a)**2+(Y-d)**2>49
jungle=((X+148)**2/85**2+(Y+90)**2/76**2<1)|((Dg<57)&(Y<70))
# Merge full route ribbons as hidden geometry for distance queries.
rv=[];rf=[]
for o in beds:
 off=len(rv);rv.extend(v.co[:] for v in o.data.vertices);rf.extend([tuple(i+off for i in f.vertices) for f in o.data.polygons])
mask=mesh(library,'Spline buffers • measured road surfaces',rv,rf,road);mask.hide_render=True
def tree(n):
 g=b.data.node_groups.new(n,'GeometryNodeTree')
 for dr in ['INPUT','OUTPUT']:g.interface.new_socket(name='Geometry',in_out=dr,socket_type='NodeSocketGeometry')
 return g
def node(g,t,x,y):
 n=g.nodes.new(t);n.location=(x,y);return n
def wire(g,a,i,d,j):g.links.new(a.outputs[i],d.inputs[j])
scat=[]
def scatter(i,zone,rate,lo,hi):
 g=tree('Habitat | '+assets[i].name);obj=mesh(F,assets[i].name+' • slope field',[],[],leaf)
 ok=zone&allow&(rand.random(X.shape)<rate)
 v=np.stack([X[ok],Y[ok],Z[ok]],axis=1)
 obj.data.clear_geometry();obj.data.from_pydata(v.tolist(),[],[]);obj.data.update()
 atr=obj.data.attributes.new('gradient','FLOAT','POINT');atr.data.foreach_set('value',slope[ok].astype('f'))
 obj.modifiers.new('Spline clearance • slope • scale','NODES').node_group=g
 src=node(g,'NodeGroupInput',-970,360);out=node(g,'NodeGroupOutput',730,320)
 path=node(g,'GeometryNodeObjectInfo',-970,30);path.inputs['Object'].default_value=mask
 prox=node(g,'GeometryNodeProximity',-740,30);wire(g,path,'Geometry',prox,0)
 falloff=node(g,'ShaderNodeMapRange',-500,40);wire(g,prox,'Distance',falloff,'Value')
 falloff.inputs[1].default_value=4.8;falloff.inputs[2].default_value=10;falloff.inputs[3].default_value=.69;falloff.inputs[4].default_value=1
 attr=node(g,'GeometryNodeInputNamedAttribute',-970,-285);attr.data_type='FLOAT';attr.inputs['Name'].default_value='gradient'
 slopeok=node(g,'ShaderNodeMath',-710,-300);slopeok.operation='GREATER_THAN' if i in [3,4] else 'LESS_THAN';wire(g,attr,0,slopeok,0);slopeok.inputs[1].default_value=.91 if i!=2 else .69
 clear=node(g,'ShaderNodeMath',-460,325);clear.operation='GREATER_THAN';wire(g,prox,'Distance',clear,0);clear.inputs[1].default_value=4.75
 both=node(g,'ShaderNodeMath',-210,315);both.operation='MULTIPLY';wire(g,clear,0,both,0);wire(g,slopeok,0,both,1)
 ob=node(g,'GeometryNodeObjectInfo',-195,50);ob.inputs['Object'].default_value=assets[i]
 ins=node(g,'GeometryNodeInstanceOnPoints',425,325);wire(g,src,0,ins,'Points');wire(g,both,0,ins,'Selection');wire(g,ob,'Geometry',ins,'Instance')
 for j in range(2):
  r=node(g,'FunctionNodeRandomValue',-200+j*210,-315);r.data_type='FLOAT';r.inputs[0].default_value=0 if j else lo;r.inputs[1].default_value=6.28 if j else hi
  if j:
   rot=node(g,'ShaderNodeCombineXYZ',255,-207);wire(g,r,0,rot,'Z');wire(g,rot,0,ins,'Rotation')
  else:
   scale=node(g,'ShaderNodeMath',78,12);scale.operation='MULTIPLY';wire(g,r,0,scale,0);wire(g,falloff,0,scale,1);wire(g,scale,0,ins,'Scale')
 wire(g,ins,0,out,0);scat.append(obj)
 print(i,len(v))
for i in range(2):scatter(i,jungle&(biome>-.8),.049,.63,1.13)
scatter(2,jungle|(Dg<42),.095,.68,1.35)
for i in [3,4]:scatter(i,(Dg<33)|(slope>1.3),.041,.59,1.36)
scatter(5,(biome>.38)&(dist<35),.011,.65,1.06)
scatter(6,(biome>-.31)&(~jungle),.017,.69,1.31)
b.context.view_layer.update()
print('instances',sum(o.is_instance for o in b.context.evaluated_depsgraph_get().object_instances))
