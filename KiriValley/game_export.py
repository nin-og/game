"""Run in a background Blender copy of Kiri.blend only."""
import bpy as b, numpy as np,json,os
from pathlib import Path
D=Path(__file__).resolve().parents[1]/'ink-frostline/public/kiri';D.mkdir(exist_ok=True)
s=b.context.scene;s.frame_set(1)
lib=b.data.collections['Assets_Library']
instances={}
for item in b.context.evaluated_depsgraph_get().object_instances:
 if not item.is_instance or 'slope field' not in item.parent.name:continue
 mat=item.matrix_world;x,y,z=mat.translation
 instances.setdefault(item.parent.name.split(' •')[0],[]).append([round(v,3) for v in [x,z,-y,mat.to_euler().z,mat.to_scale().x]])
lib.hide_viewport=False;lib.hide_render=False;b.context.view_layer.update()
b.ops.object.select_all(action='DESELECT')
paths=[];gates=[];lamps=[]
for ob in list(s.objects):
 n=ob.name
 if ob.type=='CURVE':
  paths.append(dict(name=n,width=8.6 if n.startswith('Main') else 3.74,pts=[[round(p.co.x,3),round(-p.co.y,3)] for p in ob.data.splines[0].bezier_points]))
 if n.startswith('CP '):gates.append([ob.location.x,-ob.location.y,ob.rotation_euler.z])
 if ob.type=='LIGHT' and ob.data.type=='POINT':lamps.append([ob.location.x,ob.location.z,-ob.location.y])
 if ob.type!='MESH':continue
 if n.startswith('480'):
  a=np.empty(len(ob.data.vertices)*3,dtype='f');ob.data.vertices.foreach_get('co',a)
  np.round(a[2::3]*100).astype('<i2').tofile(D/'terrain.bin');continue
 if n.startswith(('Far ridge','Foothills','Hotaru','River inversion','Spline buffers')) or 'slope field' in n:continue
 ob.select_set(True)
 if n in instances:
  ob['prototype']=n
  ob.shape_key_clear()
 if n.startswith('Tōrō'):ob['lamp']=True
 if n.startswith('Shimenawa'):ob['cord']=True
 if n.startswith('Nobori'):ob['banner']=True
 if n.startswith('Spring'):
  for v in ob.data.vertices:v.co.z=36.76
for m in list(b.data.materials):
 color=m.diffuse_color[:];name=m.name;m.name='Source '+name
 out=b.data.materials.new(name);out.diffuse_color=color;out.use_nodes=True
 out.node_tree.nodes.get('Principled BSDF').inputs[0].default_value=color
 m.user_remap(out)
paths.sort(key=lambda p:-p['width'])
json.dump(dict(paths=paths,gates=gates,lights=lamps,instances=instances),open(D/'level.json','w'),separators=(',',':'))
print(gates,instances.keys())
b.ops.export_scene.gltf(filepath=str(Path(__file__).with_name('Kiri-game.glb')),use_selection=True,export_format='GLB',export_animations=False,export_morph=False,export_extras=True,export_materials='EXPORT',export_normals=True,export_yup=True)
import gzip
p=Path(__file__).with_name('Kiri-game.glb')
(D/'valley.bin').write_bytes(gzip.compress(p.read_bytes(),compresslevel=6))
