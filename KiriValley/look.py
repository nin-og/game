import bpy as b,os
s=b.context.scene
D=os.path.dirname(__file__)+'/'
for m in b.data.materials:
 if not m.node_tree:continue
 g=m.node_tree
 p=next((n for n in g.nodes if n.type=='BSDF_PRINCIPLED'),None)
 if not p or not p.inputs['Base Color'].is_linked:continue
 def add(t,x,y):
  n=g.nodes.new(t);n.location=x,y;return n
 base=p.inputs['Base Color'].links[0].from_socket
 ao=add('ShaderNodeAmbientOcclusion',-300,830);ao.samples=4;ao.inputs['Distance'].default_value=1.75
 g.links.new(base,ao.inputs['Color'])
 mix=add('ShaderNodeMixRGB',0,680);mix.inputs[0].default_value=.51
 g.links.new(base,mix.inputs[1]);g.links.new(ao.outputs[0],mix.inputs[2]);g.links.new(mix.outputs[0],p.inputs['Base Color'])
 fres=add('ShaderNodeFresnel',0,-590);fres.inputs[0].default_value=1.32
 p.inputs['Emission Color'].default_value=(.073,.051,.024,1)
 g.links.new(fres.outputs[0],p.inputs['Emission Strength'])
 if m.name=='River':
  p.inputs['Coat Weight'].default_value=.6;p.inputs['Coat Roughness'].default_value=.075
for trans in ['ACES 2.0','ACES 1.3','AgX']:
 try:s.view_settings.view_transform=trans;break
 except TypeError:pass
print(s.view_settings.view_transform)
g=b.data.node_groups.new('Kiri | highlight diffusion','CompositorNodeTree')
s.compositing_node_group=g
g.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
layers=g.nodes.new('CompositorNodeRLayers');layers.location=(-340,0)
gl=g.nodes.new('CompositorNodeGlare');gl.inputs['Type'].default_value='Fog Glow';gl.inputs['Quality'].default_value='High'
for key,val in [('Threshold',1.2),('Strength',.26),('Size',.35)]:
 if gl.inputs.get(key):gl.inputs[key].default_value=val
out=g.nodes.new('NodeGroupOutput');out.location=(350,0)
g.links.new(layers.outputs[0],gl.inputs[0]);g.links.new(gl.outputs[0],out.inputs[0])
s.render.use_compositing=True
b.context.preferences.filepaths.save_version=0
b.ops.wm.save_as_mainfile(filepath=D+'Kiri-Enhanced.blend')

