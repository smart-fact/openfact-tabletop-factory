import bpy as B,json,sys,math,os
from pathlib import Path
from mathutils import Vector
os.chdir(Path(__file__).resolve().parents[1])
def draw(name,width):
 B.ops.wm.read_factory_settings(use_empty=True)
 D=json.load(open('work/'+name+'.json'))
 sc=B.context.scene
 sc.render.engine='CYCLES'
 sc.cycles.samples=10 if width<1000 else 32
 sc.cycles.max_bounces=5
 sc.cycles.use_denoising=True
 sc.render.resolution_x=width;sc.render.resolution_y=int(width*.75)
 sc.render.resolution_percentage=100
 sc.view_settings.view_transform='AgX'
 sc.view_settings.look='AgX - Medium High Contrast'
 sc.world=B.data.worlds.new('Studio')
 sc.world.use_nodes=True
 sc.world.node_tree.nodes['Background'].inputs[0].default_value=(.68,.74,.83,1)
 sc.world.node_tree.nodes['Background'].inputs[1].default_value=.42
 mats={}
 for k,val in dict(D['palette'],floor='DBDFE2').items():
  m=B.data.materials.new(k);m.use_nodes=True
  p=m.node_tree.nodes.get('Principled BSDF')
  col=tuple((i/255)**2.2 for i in bytes.fromhex(val))+(1,)
  m.diffuse_color=col;p.inputs['Base Color'].default_value=col
  p.inputs['Roughness'].default_value=.32 if k in ['black','blue','steel','red','green','amber'] else .5
  if k in ('steel','gold'):p.inputs['Metallic'].default_value=.85
  mats[k]=m
 fonts=[B.data.fonts.load('/System/Library/Fonts/Supplemental/Arial'+s+'.ttf') for s in ['', ' Bold']]
 for i in D['objects']:
  k=i['kind']
  if k=='mesh':
   B.ops.wm.stl_import(filepath=str(Path(i['file']).resolve()))
   o=B.context.object
   o.name=i['name']
   if 'Pico' not in i['name'] and not i['name'].startswith(('Unit','Nano','Atom')):
    mod=o.modifiers.new('Edge highlights','BEVEL')
    mod.width=min(.0028*D['span'],min(o.dimensions)*.16)
    mod.segments=3
    mod.harden_normals=True
    o.modifiers.new('Normals','WEIGHTED_NORMAL')
  elif k=='text':
   B.ops.object.text_add(location=i['p'],rotation=(math.radians(i['rot']),0,0))
   o=B.context.object;f=o.data;f.body=i['s'];f.font=fonts[int(i['bold'])]
   f.align_x=i['align'];f.align_y='CENTER';f.size=i['size']*1.27;f.resolution_u=5
  else:
   curve=B.data.curves.new('Lead','CURVE');curve.dimensions='3D';curve.bevel_depth=i['r'];curve.bevel_resolution=3;curve.use_fill_caps=True
   sp=curve.splines.new('BEZIER' if i['curved'] else 'POLY')
   pts=sp.bezier_points if i['curved'] else sp.points;pts.add(len(i['points'])-1)
   for pt,pos in zip(pts,i['points']):
    if i['curved']:pt.co=pos;pt.handle_left_type=pt.handle_right_type='AUTO'
    else:pt.co=pos+[1]
   o=B.data.objects.new('Lead',curve);sc.collection.objects.link(o)
  if 'display' in i:o.name='Readout_'+o.name
  o.data.materials.append(mats[i['mat']])
 B.ops.object.select_all(action='SELECT')
 B.ops.object.convert(target='MESH')
 for o in list(sc.objects):
  o.scale*=.001;o.location*=.001
 if width>=1000:
  B.ops.export_scene.gltf(filepath=str(Path('models/'+name+'.glb').resolve()),export_format='GLB',export_yup=True,export_materials='EXPORT')
 S=D['span']*.001
 center=Vector(D['look'])*.001
 B.ops.mesh.primitive_plane_add(size=200*S,location=(0,0,-.0001))
 B.context.object.data.materials.append(mats['floor'])
 def aim(o):o.rotation_euler=(center-o.location).to_track_quat('-Z','Y').to_euler()
 B.ops.object.camera_add(location=center+Vector(D['eye']).normalized()*S*3.5)
 cam=B.context.object;sc.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=S;cam.data.clip_start=.0002;cam.data.clip_end=S*30;aim(cam)
 for loc,power,size,color in [((-1,-1,1.7),72,1.35,(1,.94,.87)),((1,.55,1.35),48,.95,(.86,.92,1)),((.4,-1,.55),13,1,(1,1,1))]:
  B.ops.object.light_add(type='AREA',location=center+Vector(loc)*S)
  lamp=B.context.object;lamp.data.energy=power*S*S;lamp.data.shape='DISK';lamp.data.size=S*size;lamp.data.color=color;aim(lamp)
 sc.render.filepath=str(Path(('work/' if width<1000 else 'renders/')+name+'.png').resolve())
 B.ops.render.render(write_still=True)
for name in sys.argv[2:]:draw(name,int(sys.argv[1]))
