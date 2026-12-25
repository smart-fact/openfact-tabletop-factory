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
start('terminal',301,(.42,-1.25,2.05),(0,0,17))
for x in (-95,95):
 for y in (-48,48): c('Foot',x,y,2,9,4,'rubber')
b('Bottom',0,0,10,232,132,12,12,'ink')
b('Trim',0,0,16.8,231,131,1.6,11,'orange')
b('Cover',0,0,25,232,132,15,12,'case')
b('Frame',-31,19,33,150,59,2.4,4,'black')
b('EPD',-31,19,34.3,139,47.74,.6,1,'paper')
first=len(items['objects'])
b('Stripe',-31,36,34.65,139,13,.08,.03,'amber')
txt('CUT-01    /    CUTTING',-97,36,34.8,6,'ink',0,'LEFT')
txt('READY',33,36,34.8,6,'ink',0,'RIGHT')
txt('JOB 14284',-97,19,34.8,11,'ink',0,'LEFT')
txt('8 KITS',33,19,34.8,8,'ink',0,'RIGHT')
txt('4 × 650    /    3 × 900    /    1 × 1200 mm',-97,4,34.8,5.5,'ink',0,'LEFT')
for obj in items['objects'][first:]:obj['display']=True
txt('OpenFACT',-103,56,32.65,7,'white',0,'LEFT')
txt('WORKSTATION   /   01',102,56,32.65,4.2,'white',0,'RIGHT')
b('RFID',77,17,32.9,52,58,1.2,7,'ink')
b('Tag',77,20,33.7,11,16,.45,1,'white')
b('TagInset',77,20,34,9,14,.3,1,'ink')
for side in [-1,1]:
 for r in (12,18):
  wire([(77+side*r*cos(a/24),20+r*sin(a/24),34) for a in range(-14,15)],.75,'white',False)
txt('TAP   /   RFID',77,-3,34,4.4,'white')
for i,(x,m,label) in enumerate([(-73,'red','PROBLEM'),(0,'amber','PAUSE'),(73,'green','START   /   FINISH')]):
 for r,z,h,col in [(15.5,33.3,1.7,'black'),(14,34.9,1.6,'steel'),(13.3,36,1.2,'ink'),(11.5,37,3,m),(11,38.7,.7,m)]:c('Key'+str(i),x,-33,z,r,h,col)
 txt(label,x,-55,32.65,5,'white')
for x,w,h in [(55,15,7.5),(83,10,4.6)]:
 b('Shell',x,-66.25,24,w,h,1,min(h*.4,1.6),'steel',90)
 b('Socket',x,-66.85,24,w-1.4,h-1.4,.7,1,'black',90)
 b('Insert',x,-67.3,24,w*.61,1,.3,.3,'gray',90)
save()
