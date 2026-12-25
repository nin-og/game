import bpy as b,os
s=b.context.scene
s.render.engine='BLENDER_WORKBENCH'
s.display.render_aa='FXAA'
sh=s.display.shading;sh.light='STUDIO';sh.color_type='MATERIAL';sh.show_shadows=False;sh.show_cavity=False
b.data.objects['River inversion'].hide_render=True
s.render.resolution_x=800;s.render.resolution_y=450;s.render.resolution_percentage=100
s.render.filepath=os.path.dirname(__file__)+'/test/f'
s.render.image_settings.file_format='JPEG';s.render.image_settings.quality=93
b.ops.render.render(animation=True)
