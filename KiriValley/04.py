# Packed, seamless grain atlas
vv,uu=np.mgrid[:512,:512]*tau/512
grain=sum(np.sin(uu*rand.integers(-k,k+1)+vv*rand.integers(1,k+1)+rand.uniform(0,tau))/k**.22 for k in [4,9,20,48,100,216] for _ in range(30))
grain=np.clip(.52+.16*grain/grain.std(),0,1)
atlas=b.data.images.new('Kiri | mineral grain',512,512)
atlas.colorspace_settings.name='Non-Color'
atlas.pixels.foreach_set(np.stack([grain]*3+[np.ones_like(grain)],axis=-1).astype('f').ravel());atlas.update();atlas.pack()
for m,color in [(rock,(.119,.18,.057)),(road,(.48,.293,.143)),(cut,(.32,.221,.118)),(water,(.032,.22,.208))]:
 m.diffuse_color=(*color,1);bs(m).inputs[0].default_value=m.diffuse_color
rock.name='Watershed • lichen and shale'
def pbr(m):
 g=m.node_tree;p=bs(m);p.location=(520,200);next(n for n in g.nodes if n.type=='OUTPUT_MATERIAL').location=(840,200)
 co=node(g,'ShaderNodeTexCoord',-1200,230);mp=node(g,'ShaderNodeMapping',-990,230);wire(g,co,'Object',mp,0)
 mp.inputs['Scale'].default_value=(.38,.38,3.2) if m in [wood,bark] else ((.22,.059,.062) if m==water else (.39,)*3)
 img=node(g,'ShaderNodeTexImage',-735,-160);img.image=atlas;img.projection='BOX';img.projection_blend=.35;wire(g,mp,0,img,0)
 no=node(g,'ShaderNodeTexNoise',-714,350);wire(g,mp,0,no,0);no.inputs['Scale'].default_value=.19 if m==rock else 2.5;no.inputs['Detail'].default_value=6
 r=node(g,'ShaderNodeValToRGB',-340,370);wire(g,no,0,r,0);wire(g,r,0,p,'Base Color')
 l,h=r.color_ramp.elements;l.position=.28;h.position=.73
 l.color=tuple(v*.38 for v in m.diffuse_color[:3])+(1,);h.color=tuple(v*1.45 for v in m.diffuse_color[:3])+(1,)
 if m in [stone,rock]:
  l.color=(.036,.048,.047,1);h.color=(.245,.313,.087,1);r.color_ramp.elements.new(.49).color=(.115,.15,.064,1) if m==rock else (.185,.201,.185,1)
 if m==water:h.position=.67;h.color=(.85,.98,.94,1);r.color_ramp.elements.new(.595).color=(.036,.266,.26,1)
 rg=node(g,'ShaderNodeMapRange',-272,7);wire(g,img,0,rg,0);wire(g,rg,0,p,'Roughness')
 rg.inputs[3].default_value,rg.inputs[4].default_value=(.06,.22) if m==water else ((.19,.54) if m in [stone,ink] else (.47,.89))
 bu=node(g,'ShaderNodeBump',45,-285);wire(g,img,0,bu,'Height');wire(g,bu,0,p,'Normal');bu.inputs['Strength'].default_value=.32;bu.inputs['Distance'].default_value=.046
 if m in [pine,maple,leaf,moss]:p.inputs['Subsurface Weight'].default_value=.095
 return mp
for material in [rock,stone,road,cut,wood,bark,reed,ink,leaf,pine,maple,moss]:pbr(material)
flow=pbr(water)
bs(gold).inputs['Metallic'].default_value=.78
bs(paper).inputs['Emission Color'].default_value=(1,.39,.075,1);bs(paper).inputs['Emission Strength'].default_value=1.85
s.world=b.data.worlds.new('First light');s.world.use_nodes=True
g=s.world.node_tree;bg=next(n for n in g.nodes if n.type=='BACKGROUND')
sky=node(g,'ShaderNodeTexSky',-520,160);sky.sky_type='SINGLE_SCATTERING';sky.sun_elevation=radians(14);sky.sun_rotation=radians(135);sky.sun_disc=False
wire(g,sky,0,bg,0);bg.inputs[1].default_value=.32
sun=b.data.lights.new('Amber rim','SUN');sun.energy=3.8;sun.color=(1,.69,.4);sun.angle=.08
link(L,'Amber rim',sun).rotation_euler=V((.68,.64,-.42)).to_track_quat('-Z','Y').to_euler()
fog=mat('Gorge • low cloud',(.8,.89,1));g=fog.node_tree;g.nodes.clear()
out=node(g,'ShaderNodeOutputMaterial',400,0);vol=node(g,'ShaderNodeVolumeScatter',150,0);wire(g,vol,0,out,'Volume')
tex=node(g,'ShaderNodeTexCoord',-850,0);dd=node(g,'ShaderNodeVectorMath',-595,0);dd.operation='DISTANCE';dd.inputs[1].default_value=(.5,.5,.25)
mul=node(g,'ShaderNodeVectorMath',-740,-245);mul.operation='MULTIPLY_ADD';mul.inputs[1].default_value=(1,0,1);mul.inputs[2].default_value=(0,.5,0);wire(g,tex,0,mul,0);wire(g,mul,0,dd,0)
rg=node(g,'ShaderNodeMapRange',-245,0);rg.inputs[2].default_value=.51;rg.inputs[3].default_value=.023;rg.inputs[4].default_value=0;wire(g,dd,'Value',rg,0);wire(g,rg,0,vol,'Density')
mist=box(L,'River inversion',(0,-48,28),(68,372,68),fog);mist.display_type='WIRE'
overview=cam('Cam_Overview',(290,-541,511),(0,0,83),1060)
jc=cam('Cam_Checkpoint2_Jungle',(-157,-116,24),(-155,-86,28),0,26)
gc=cam('Cam_Shortcut_Gorge',(-96,75,63),(-111,105,75),0,27)
sc=cam('Cam_Summit_Walkthrough',(162,288,187),(109,197,140),0,28)
s.camera=sc;s.render.engine='CYCLES';s.cycles.samples=48;s.cycles.max_bounces=4;s.cycles.use_denoising=True
s.render.resolution_x=1920;s.render.resolution_y=1080;s.render.fps_base=1
s.render.image_settings.file_format='PNG'
s.view_settings.view_transform='AgX'

