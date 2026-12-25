# Beyond the playable boundary
for j in range(3):
 haze=mat('Distant range '+str(j),(.12,.173,.216));p=bs(haze);p.inputs['Emission Color'].default_value=(.27+j*.09,.223+j*.09,.199+j*.11,1);p.inputs['Emission Strength'].default_value=.73
 rows=[]
 for i in range(721):
  t=tau*i/720;rad=410+j*180
  h=52+j*45+22*sin(t*13+j)+9*cos(t*23+j)+3*sin(t*81)+1.6*cos(195*t+j)
  rows.append([(r*cos(t),r*sin(t),z) for r,z in [(rad-55,-80),(rad,h),(rad+55,-80)]])
 ob=surface(T,'Far ridge | '+str(j),rows,haze);ob.visible_shadow=False
 p.inputs[0].default_value=(.001,.001,.001,1);p.inputs['Specular IOR Level'].default_value=0
 for pol in ob.data.polygons:pol.use_smooth=True
 ob.hide_render=False;ob.display_type='WIRE'

# Smooth ground transition at the temple
batch()
for j in range(130):
 x,y=rand.uniform([-178,-108],[-158,-92])
 if min(np.linalg.norm(q-[x,y],axis=1).min() for q in paths)<6 or abs(x+167)<4.8:continue
 z=height(x,y)
 if j%5==1:blob((x,y,z-.34),(.95,.73,.68),moss)
 for k in range(8):blade((x,y,z-.055),k*2.4,.83,.13,rand.uniform(.37,.87),leaf if k%2 else pine)
finish('Temple • fern border',F,0)
for ob in s.objects:
 if ob.name.startswith('Far ridge'):ob.hide_select=True

ring=[(x,0) for x in range(480)]+[(480,y) for y in range(480)]+[(x,480) for x in range(480,0,-1)]+[(0,y) for y in range(480,0,-1)]+[(0,0)]
rows=[]
for i,(ix,iy) in enumerate(ring):
 x=ix-240;y=iy-240;h=Z[iy,ix]
 rows.append([(x*(1+.81*t),y*(1+.81*t),h*(1-t)**3-32*t+sin(pi*t)*(14*sin(i*.041)+9*cos(i*.117))) for t in np.linspace(0,1,24)])
skirt=surface(T,'Foothills • boundary',rows,rock)
for pol in skirt.data.polygons:pol.use_smooth=True
for ob in [skirt]+[o for o in T.objects if o.name.startswith('Far ridge')]:
 dr=ob.driver_add('hide_render').driver;v=dr.variables.new();v.name='scale';v.type='SINGLE_PROP';v.targets[0].id_type='SCENE';v.targets[0].id=s;v.targets[0].data_path='camera.data.ortho_scale';dr.expression='scale>300'
