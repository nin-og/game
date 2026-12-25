phase='(6.283185307179586*(frame-1)/239)'
def drive(target,prop,index,formula):
 d=target.driver_add(prop,index) if index>=0 else target.driver_add(prop)
 d.driver.expression=formula.replace('@',phase)
def flutter(o,weights,n):
 o.shape_key_add(name='Rest')
 k=o.shape_key_add(name='Gust');k.slider_min=-1
 for i,v in enumerate(k.data):v.co+=V(weights(v.co,i))
 drive(k,'value',-1,f'.64*sin(@+{n})+.25*sin(3*@+{2*n})+.11*cos(7*@+{n})')
for i in [0,1,2,5,6]:
 flutter(assets[i],lambda p,j:(.0035*max(0,p.z)**2,.01*p.z,.018*p.z*sin(p.x)),i)
for i,r in enumerate(ropes):
 drive(r,'rotation_euler',0,f'.031*sin(2*@+{i})+.011*cos(5*@)')
for e in [-1,1]:
 x=-167+e*5.8;y=-91.5;z=height(x,y)
 batch();pole(x,y,z-.5,.106,7.9,wood);beam((x-.2*e,y,z+7),(x+1.79*e,y,z+7),.128,gold);finish('Banner standard')
 o=surface(A,'Nobori | woven silk',[[(x+e*(.12+i*.118),y+.05*sin(i),z+7-j*.22) for i in range(13)] for j in range(23)],ver)
 o.data.materials.append(gold)
 for p in o.data.polygons:
  i=p.index%12;j=p.index//12
  if j in (1,19,21) or 2<abs(i-5.5)+abs(j-8)<4:p.material_index=1
 flutter(o,lambda p,i:(0,(i//13)/22*(.51+.32*sin(i%13*.42+i//13*.6)),0),e)
# Cylindrical embedding of the stream axis keeps noise continuous across the wrap
g=water.node_tree
sep=node(g,'ShaderNodeSeparateXYZ',-952,750);wire(g,flow,0,sep,0)
add=node(g,'ShaderNodeMath',-715,750);add.operation='ADD';wire(g,sep,1,add,0);drive(add.inputs[1],'default_value',-1,'@')
comb=node(g,'ShaderNodeCombineXYZ',-245,830);wire(g,sep,0,comb,0)
for i,operation in enumerate(['SINE','COSINE']):
 trig=node(g,'ShaderNodeMath',-495,750+i*190);trig.operation=operation;wire(g,add,0,trig,0);wire(g,trig,0,comb,i+1)
for nd in g.nodes:
 if nd.type in ['TEX_IMAGE','TEX_NOISE']:wire(g,comb,0,nd,0)
glow=mat('Hotaru | bioluminescence',(1,.93,.12));bs(glow).inputs['Emission Color'].default_value=(1,.83,.094,1);bs(glow).inputs['Emission Strength'].default_value=12
swarm=mesh(A,'Hotaru • night patrol',[(x,y,height(x,y)+rand.uniform(1.4,5)) for x,y in rand.uniform([-174,-111],[-143,-93],(112,2))],[],glow)
swarm.shape_key_add(name='Origin')
for j in range(2):
 k=swarm.shape_key_add(name='Drift '+str(j));k.slider_min=-1
 for i,p in enumerate(k.data):p.co+=V((.82*sin(i+j*pi/2),.63*cos(i+j*pi/2),.48*sin(3*i+j*pi/2)))
 drive(k,'value',-1,['sin(@)','cos(@)'][j])
g=tree('Hotaru • flight');swarm.modifiers.new('Fireflies','NODES').node_group=g
src=node(g,'NodeGroupInput',-530,220);ico=node(g,'GeometryNodeMeshIcoSphere',-540,-56);ico.inputs[0].default_value=.039
sm=node(g,'GeometryNodeSetMaterial',-280,-60);sm.inputs['Material'].default_value=glow;wire(g,ico,0,sm,0)
inst=node(g,'GeometryNodeInstanceOnPoints',0,210);wire(g,src,0,inst,'Points');wire(g,sm,0,inst,'Instance');wire(g,inst,0,node(g,'NodeGroupOutput',260,210),0)
for i,val in enumerate([1.65,1.34,.45]):
 drive(sc,'location',i,str(sc.location[i])+f'+{val}*(cos(@)-1)')
drive(sc,'rotation_euler',2,str(sc.rotation_euler.z)+'+.017*sin(@)')
s.frame_set(1)
def state(f):
 s.frame_set(f);b.context.view_layer.update()
 return np.array([o.data.shape_keys.key_blocks[1].value for o in assets if o.data.shape_keys]+[r.rotation_euler.x for r in ropes]+list(sc.location)+[swarm.data.shape_keys.key_blocks[1].value])
a1=state(1);a2=state(65);a3=state(240);print('Loop error',max(abs(a3-a1)),'motion',max(abs(a2-a1)));s.frame_set(1)
s.camera=jc
for area in b.context.screen.areas:
 if area.type=='VIEW_3D':
  sp=area.spaces.active;sp.clip_end=3000;sp.overlay.show_overlays=False;sp.shading.color_type='MATERIAL';sp.region_3d.view_perspective='CAMERA'

