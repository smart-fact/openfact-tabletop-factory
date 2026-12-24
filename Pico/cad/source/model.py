"""OpenFACT concept assemblies. All source coordinates in mm."""
import cadquery as cq, json, math, sys, os
from pathlib import Path
import trimesh as tm
from math import sin,cos,pi
base=Path(__file__).resolve().parents[1]
os.chdir(base)
for d in ['work','renders','models']:Path(d).mkdir(exist_ok=True)
palette=dict(ink='17202A',case='303C48',steel='B5C1CA',dark='0D141A',red='E43736',amber='FFB900',orange='FF671F',white='F8F8F3',paper='F9F8EE',blue='0096CD',gray='81909B',light='DCE1E5',green='279674',black='090E12',gold='C9944E',pcb='17695F',tote='576977',rubber='212631')
def start(name,span,eye,look):
 global ass,items,project
 project=name
 ass=cq.Assembly(name=name)
 items=dict(span=span,eye=eye,look=look,palette=palette,objects=[])
def item(kind,mat,**kw):
 items['objects'].append(dict(kind=kind,mat=mat,**kw))
def save():
 ass.save('models/'+project+'.step')
 Path('work/'+project+'.json').write_text(json.dumps(items))
 print(project,len(items['objects']),flush=True)
def solid(n,s,m,proxy=False):
 k=n+'_'+str(len(ass.objects))
 color=bytes.fromhex(palette[m])
 assert s.val().isValid(),k
 ass.add(s,name=k,color=cq.Color(*[c/255 for c in color]))
 if not proxy:
  file='work/'+project+k+'.stl'
  s.val().exportStl(file,tolerance=.025,angularTolerance=.12)
  item('mesh',m,file=file,name=k)
def brick(w,d,h,r):
 a=cq.Workplane('XY').box(w,d,h)
 if r:a=a.edges('|Z').fillet(r)
 return a
def b(n,x,y,z,w,d,h,r,m,rot=0,proxy=False):
 a=brick(w,d,h,r)
 if rot:a=a.rotate((0,0,0),(1,0,0),rot)
 solid(n,a.translate((x,y,z)),m,proxy)
def c(n,x,y,z,r,h,m):
 solid(n,cq.Workplane('XY').circle(r).extrude(h).translate((x,y,z-h/2)),m)
def txt(s,x,y,z,size,m='white',rot=0,align='CENTER',bold=True):
 item('text',m,s=s,p=[x,y,z],size=size,rot=rot,align=align,bold=bold)
def wire(coords,r,m,curved=True):
 item('wire',m,points=coords,r=r,curved=curved)
start('pico-console',203,(.6,-1.4,1.7),(0,0,12))
for x in [-62,62]:
 for y in [-30,30]:c('Foot',x,y,1.5,5,3,'rubber')
b('Base',0,0,5,150,84,4,8,'ink')
b('Trim',0,0,7.5,149,83,1,7.8,'orange')
a=brick(150,84,16,8).cut(brick(145,79,17,6).translate((0,0,-3)))
for x in [-50,-18,14]:a=a.cut(cq.Workplane().center(x,-3).circle(9).extrude(15))
a=a.cut(brick(26,57,20,2).translate((50,5,0))).cut(brick(14,20,18,1).translate((50,39,0)))
solid('Lid',a.translate((0,0,16)),'case')
for i,(x,m,name) in enumerate([(-50,'red','Cutting'),(-18,'amber','Assembly'),(14,'green','Packing')]):
 for r,z,h,col in [(8.8,20,10,'ink'),(11,24.7,1.4,'steel'),(10.3,25.8,1.2,'black'),(8.7,27,2,m),(8.25,28.2,.7,m)]:c('Key'+str(i),x,-3,z,r,h,col)
 txt(name,x,-23,24.15,4.6)
 txt('GP'+str(15-i),x,14,24.15,3.1,'light')
for x in [-68,68]:
 for y in [-35,35]:
  c('Screw',x,y,24.1,1.65,.3,'steel')
  c('Socket',x,y,24.31,.71,.15,'dark')
txt('OpenFACT',-60,29,24.15,7,'white',0,'LEFT')
txt('TABLETOP   /   01',25,29,24.15,3.25,'orange',0,'RIGHT')
txt('PICO  2',50,-31,24.15,3.7,'white')
b('Mount',50,5,13,27,58,10,2,'ink')
b('HeaderLeft',41.11,5,20.5,2.4,51,5,.2,'black')
b('HeaderRight',58.89,5,20.5,2.4,51,5,.2,'black')
parts=cq.importers.importStep('work/rpi_pico2.step').solids().vals()
assert len(parts)==373
groups={}
for i,part in enumerate(parts):
 m='pcb' if i==372 else 'black' if i in [34,44,72,113,127] else 'white' if i in [38,114] else 'gold' if i>265 else 'steel'
 groups.setdefault(m,[]).append(part.translate((50,5,23)))
for m,solids in groups.items():
 group=cq.Compound.makeCompound(solids)
 ass.add(group,name='Pico_'+m,color=cq.Color(*[v/255 for v in bytes.fromhex(palette[m])]))
 file='work/Pico_'+m+'.stl'
 group.exportStl(file,tolerance=.03,angularTolerance=.25)
 item('mesh',m,file=file,name='Pico_'+m)
txt('Pico 2',50,-8,24.25,2.8,'white')
save()
