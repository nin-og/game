import bpy as b,os
D=os.path.dirname(__file__)+'/'
s=b.context.scene
cp=b.context.preferences.addons['cycles'].preferences
cp.compute_device_type='OPTIX';cp.refresh_devices()
for d in cp.devices:d.use=d.type=='OPTIX';print(d.name,d.use)
if any(d.use for d in cp.devices):s.cycles.device='GPU'
s.render.use_persistent_data=True;s.cycles.samples=14;s.render.resolution_percentage=67
for i in [0,3]:
 s.camera=b.data.objects[['Cam_Overview','Cam_Checkpoint2_Jungle','Cam_Shortcut_Gorge','Cam_Summit_Walkthrough'][i]]
 for ob in s.objects:
  if ob.name.startswith(('Far ridge','Foothills')):ob.hide_render=i==0
 s.render.filepath=D+'view%d.png'%i;b.ops.render.render(write_still=True)
