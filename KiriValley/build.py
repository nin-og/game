import os
D=os.path.dirname(os.path.abspath(__file__))+'/'
building=True
for filename in ('01.py','02.py','03.py','04.py','horizon.py','05.py'):
 if os.path.isfile(D+filename):exec(compile(open(D+filename,encoding='utf-8-sig').read(),filename,'exec'))
s.render.use_file_extension=True
b.context.preferences.filepaths.save_version=0
save('Kiri-Enhanced')
