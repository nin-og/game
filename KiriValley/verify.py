import bpy as b, os
from mathutils import kdtree
s=b.context.scene
D=os.path.dirname(__file__)+'/'
pts=[]
for o in b.data.collections['02_Path_and_Shortcuts'].objects:
 if o.type=='CURVE':
  for p in o.data.splines[0].bezier_points:pts.append((p.co.x,p.co.y,0))
kd=kdtree.KDTree(len(pts))
for i,p in enumerate(pts):kd.insert(p,i)
kd.balance()
res={}
for item in b.context.evaluated_depsgraph_get().object_instances:
 if item.is_instance:
  x,y,z=item.matrix_world.translation;dist=kd.find((x,y,0))[2]
  name=item.parent.name
  res[name]=min(dist,res.get(name,999))
print(res)
h=b.data.collections.new('Backdrop | disable for route plan');b.data.collections['01_Terrain'].children.link(h)
for o in list(s.objects):
 if o.name.startswith(('Far ridge','Foothills')):
  o.driver_remove('hide_render')
  o.hide_render=False;h.objects.link(o);b.data.collections['01_Terrain'].objects.unlink(o)
s.camera=b.data.objects['Cam_Checkpoint2_Jungle']
b.data.objects['Cam_Summit_Walkthrough'].data.lens=25
b.context.preferences.filepaths.save_version=0
b.ops.wm.save_as_mainfile(filepath=D+'Kiri-Enhanced.blend')

