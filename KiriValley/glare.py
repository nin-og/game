import bpy as b
g=b.data.node_groups.new('a','CompositorNodeTree')
n=g.nodes.new('CompositorNodeGlare')
print([p.identifier for p in n.bl_rna.properties if 'type' in p.identifier or 'quality' in p.identifier])
print([(p.name,str(getattr(p,'default_value',None))) for p in n.inputs])
