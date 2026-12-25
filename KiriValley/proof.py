import bpy as b,os
s=b.context.scene
s.cycles.samples=4;s.render.resolution_percentage=35
s.render.filepath=os.path.dirname(__file__)+'/enhanced.png'
b.ops.render.render(write_still=True)
