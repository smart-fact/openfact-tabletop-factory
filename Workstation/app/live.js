import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {create,jobs,names,stations,identify} from './terminal.cjs'
import {connected} from './connected.js'
import {cut} from './connect.cjs'
const line=!!models.dock,f=create(line),views=[],buttons=[...document.querySelectorAll('#steps button')]
const $=id=>document.getElementById(id),pairings=new Map()
if(line){
 document.body.classList.add('line')
 document.title=$('title').textContent='Tabletop factory'
 $('identityTitle').textContent='Clipboard dock'
 $('mode').textContent='Connected simulation'
}
const actions=['problem','pause','green']
function metrics(s){
 document.querySelectorAll('.metrics b').forEach((b,i)=>{
  const sec=Math.floor(s.times[i]/1000)
  b.textContent=[Math.floor(sec/60),sec%60].map(x=>String(x).padStart(2,'0')).join(':')
 })
}
function instructions(s){
 if(!s.job)return 'No job selected'
 const j=s.job
 return [j.cut.map((v,i)=>v+' × '+[650,900,1200][i]).join(' + ')+' mm',
 'Fit '+j.target+' pivot brackets',j.kits+' kits · Tote '+(j.box||'unassigned')][s.station]
}
function render(s){
 $('station').value=stations[s.station];$('operator').value=s.operator
 for(const id of ['station','operator','pair'])$(id).disabled=s.locked
 $('state').textContent=s.status;$('state').className=s.status==='REVIEW'?'ok':''
 $('message').textContent=s.message
 $('summary').textContent=s.job?'Job '+s.job.id+' · '+s.job.kits+' kits':''
 $('where').textContent=stations[s.station]+' · '+names[s.station]
 $('sheet').textContent=s.job?'Job '+s.job.id+' · '+instructions(s):'Choose a station, then identify a job.'
 $('route').textContent=names.map((v,i)=>(i<s.step?'✓ ':'')+v).join('  →  ')
 $('green').textContent=s.phase==='PAUSED'?'Resume':s.phase==='RUNNING'?'Finish':'Start'
 buttons[0].disabled=!['RUNNING','PAUSED'].includes(s.phase)
 buttons[1].disabled=s.phase!=='RUNNING'
 buttons[2].disabled=s.pending||!['RUNNING','PAUSED','READY'].includes(s.phase)
 $('extra').replaceChildren()
 function offer(id,title){
  const b=document.createElement('button');b.id=id;b.textContent=title;b.onclick=()=>act(id);$('extra').append(b)
 }
 if(s.pending){offer('cancel','Keep working');offer('confirm','Confirm finish')}
 if(s.phase==='PROBLEM')offer('resolve','Resolve issue and pause')
 $('tote').value=s.tote;$('fault').textContent=s.offset?'Remove 24 g':'Add 24 g'
 $('mass').textContent=(s.qty===null?'Uncertain count':s.qty+' of '+s.box.target+' brackets')+' · '+s.net+' g net · '+(s.net+s.box.tare)+' g gross'
 $('total').textContent=f.events.length+' events'
 $('events').replaceChildren(...f.events.slice(-5).reverse().map(e=>{
  const li=document.createElement('li')
  for(const [tag,value] of [['time',e.utc.slice(11,19)+' UTC'],['span',e.station],['span',e.job||'...'],['b',e.detail],['span',e.operator]]){
   const cell=document.createElement(tag);cell.textContent=value;li.append(cell)
  }
  return li
 }))
 metrics(s);views.forEach(fn=>fn(s))
}
// A server is something a person chooses, on the page with one bench. Then connected.js draws and acts instead.
const server=line?null:connected({views,metrics,idle(){$('code').placeholder='Scan or type 14284';$('title').textContent='Workstation';$('mode').textContent='Local trial · Sample jobs';$('extra').removeAttribute('data-shows');$('events').removeAttribute('data-shows');render(f.read())}})
function act(...args){if(server?.on)return server.act(...args);render(f.act(...args))}
buttons.forEach((b,i)=>b.onclick=()=>act(actions[i]))
document.querySelectorAll('#tags button').forEach((b,i)=>b.onclick=()=>act('scan','TAG:'+jobs[i].tag,'sample'))
$('scan').onsubmit=e=>{e.preventDefault();if(server?.on)server.scan($('code').value);else act('scan',$('code').value,'barcode');$('code').value=''}
for(const id of ['operator','station'])$(id).onchange=()=>act(id,$(id).value)
$('tote').onchange=()=>act('tote',+$('tote').value)
$('plus').onclick=()=>act('part',1)
$('minus').onclick=()=>act('part',-1)
$('fault').onclick=()=>act('load',f.read().offset?0:24)
$('reset').onclick=()=>{f.reset();$('code').value=$('pair').value='';render(f.read())}
function receive(id,row){
 const tell=t=>$('device').textContent=t
 if(row.startsWith('ERROR:'))return tell('Check the connection and present only one tag or press one button.')
 if(id==='keys'){
  if(/^STEP:[012]$/.test(row))act(actions[+row.at(-1)],null,'Pico')
  return
 }
 if(!/^TAG:[\da-f:\- ]+$/i.test(row))return
 const code=row.toUpperCase().replace(/^TAG:/,'').replace(/[:\- ]/g,'')
 if(![8,14,20].includes(code.length))return tell('Invalid UID length.')
 if(server?.on)return server.tag(code)
 if($('pair').value!==''){
  const index=+$('pair').value;$('pair').value=''
  if(f.read().locked||pairings.has(code)||identify('TAG:'+code)>=0)return tell('Cannot pair during work or replace an existing tag.')
  pairings.set(code,index);act('scan',jobs[index].id,'pairing')
  tell('Paired with '+jobs[index].id+' for this session.');return
 }
 act('scan',pairings.has(code)?jobs[pairings.get(code)].id:'TAG:'+code,'RFID')
}
for(const id of ['keys','rfid'])$(id).onclick=async()=>{
 const button=$(id),label=button.textContent
 let port,reader
 button.disabled=true
 try{
  if(!navigator.serial)throw Error('Web Serial unavailable')
  port=await navigator.serial.requestPort();await port.open({baudRate:115200})
  reader=port.readable.getReader();button.textContent=label+' ✓'
  $('device').textContent=label+' connected.'
  let buf=''
  const decoder=new TextDecoder()
  while(true){
   const {value,done}=await reader.read();if(done)break
   const rows=(buf+decoder.decode(value,{stream:true})).split('\n');buf=rows.pop()
   if(buf.length>256)buf=''
   rows.forEach(row=>receive(id,row.trim()))
  }
  $('device').textContent=label+' disconnected.'
 }catch{$('device').textContent=label+' unavailable. Check USB access and reconnect.'}
 finally{reader?.releaseLock();if(port)await port.close().catch(()=>{});button.textContent=label;button.disabled=false}
}
function save(name,content,type){
 const a=document.createElement('a');a.download=name
 a.href=URL.createObjectURL(new Blob([content],{type}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
const fields=['seq','utc','type','job','station','operator','phase','status','work_ms','pause_ms','problem_ms','wait_ms']
$('csv').onclick=()=>save('work.csv',[fields.join(','),...f.events.map(e=>fields.map(k=>e[k]).join(','))].join('\r\n'),'text/csv')
$('json').onclick=()=>save('factory.jsonl',f.events.map(e=>JSON.stringify(e)).join('\n')+'\n','application/x-ndjson')
if(server?.on)server.start();else render(f.read())
setInterval(()=>{if(!server?.on)metrics(f.read())},500)
function screen(model,x,y,z,w,h){
 const c=document.createElement('canvas');c.width=900;c.height=Math.round(900*h/w)
 const ctx=c.getContext('2d'),tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace
 const plane=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex}))
 if(y===.035)plane.rotation.x=-Math.PI/2
 plane.position.set(x,y,z);model.add(plane)
 const paint=(lines,idx=-1,colour='#fac553',ink='#142230')=>{
  const height=c.height/lines.length
  lines.forEach((line,i)=>{
   ctx.fillStyle=i===idx?colour:'#f8f7ef';ctx.fillRect(0,i*height,c.width,height+1)
   ctx.fillStyle=i===idx?ink:'#142230';ctx.textBaseline='middle';ctx.textAlign='center';ctx.font='bold '+height*.68+'px Arial'
   ctx.fillText(line,c.width/2,(i+.5)*height,846)
  })
  tex.needsUpdate=true
 }
 /* The bench and its status, the job and the words, each cut to its line. The status is never cut. */
 paint.connected=({bench,status,name,words,colour,ink})=>{
  ctx.font='bold '+c.height/3*.68+'px Arial'
  const width=t=>ctx.measureText(t).width,after='   /   '+status,before=cut(bench,846-width(after),width)
  paint([before.length>2?before+after:status,cut(name,846,width),cut(words,846,width)],0,colour,ink)
 }
 return paint
}
async function view(id,span,centre,eye){
 const el=$(id),bytes=Uint8Array.from(atob(models[id]),c=>c.charCodeAt(0))
 const data=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 const m=(await new GLTFLoader().parseAsync(data,'')).scene
 const r=new T.WebGLRenderer({alpha:true,antialias:true}),scene=new T.Scene()
 const camera=new T.OrthographicCamera(-1,1,1,-1,.01,10)
 r.setPixelRatio(Math.min(devicePixelRatio,2))
 scene.environment=new T.PMREMGenerator(r).fromScene(new RoomEnvironment()).texture
 scene.environmentIntensity=.65
 const light=new T.DirectionalLight(0xffffff,1.85);light.position.set(1,3,2)
 scene.add(light,new T.HemisphereLight(0xffffff,0xaabbbb,.7),m)
 const controls=new OrbitControls(camera,r.domElement)
 camera.position.set(...eye);controls.target.set(0,centre,0);controls.enablePan=false;controls.enableZoom=false;controls.update()
 const draw=()=>r.render(scene,camera)
 controls.addEventListener('change',draw)
 let change=()=>{}
 if(id==='dock'){
  const groups=jobs.map(()=>new T.Group())
  for(const o of [...m.children]){
   const match=o.name.match(/^Card(\d)_/)
   if(match)groups[+match[1]].add(o)
   if(o.name.startsWith('Readout_'))o.visible=false
  }
  m.add(...groups)
  const panel=screen(m,-.029,.056,.116,.139,.04774)
  change=s=>{
   groups.forEach((g,i)=>g.position.y=i===s.selected?.012:0)
   panel(jobs.map((j,i)=>'0'+(i+1)+'    '+(j.hold?'HOLD ':'JOB ')+j.id),s.selected)
  }
 }else if(id==='box'){
  const parts=[]
  for(const o of [...m.children]){
   if(/^(Label_|Readout_)/.test(o.name))o.visible=false
   if(o.name.startsWith('Bracket_'))parts.push(o)
  }
  for(const part of [...parts]){const copy=part.clone();copy.position.z-=.128;m.add(copy);parts.push(copy)}
  const label=screen(m,0,.168,.1425,.098,.044),left=screen(m,-.103,.058,.153,.139,.04774),right=screen(m,.055,.058,.153,.139,.04774)
  change=s=>{
   parts.forEach((o,i)=>o.visible=i<s.n)
   label(['BOX '+s.box.box,'PIVOT BRACKETS'])
   left(['JOB '+s.box.id,s.selected===s.tote?s.status:'CHECK JOB'],1,s.status==='IN PROGRESS'||s.status==='REVIEW'?'#fac553':'#ff7566')
   right([s.qty===null?'CHECK':s.qty+' / '+s.box.target+' PARTS',(s.net/1000).toFixed(3)+' kg'])
  }
 }else{
  for(const o of m.children)if(o.name.startsWith('Readout_'))o.visible=false
  const panel=screen(m,-.031,.035,-.019,.139,.04774)
  change=s=>s.bench?panel.connected(s):panel([stations[s.station]+'   /   '+(s.pending?'CONFIRM':s.phase),
   s.job?'JOB '+s.job.id+'    '+s.job.kits+' kits':'Present tag or barcode',instructions(s)],0,
   ['HOLD','PROBLEM','BLOCKED'].includes(s.phase)?'#ff7566':'#fac553')
  const ray=new T.Raycaster()
  function hit(e){
   const rect=el.getBoundingClientRect()
   ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},camera)
   const name=ray.intersectObject(m,true)[0]?.object.name||''
   return /^Key[012]_/.test(name)?+name[3]:-1
  }
  let down
  el.onpointerdown=e=>down=[e.clientX,e.clientY]
  el.onpointermove=e=>r.domElement.style.cursor=hit(e)>=0?'pointer':'grab'
  el.onpointerup=e=>{const i=hit(e);if(i>=0&&down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<6)buttons[i].click()}
  buttons.forEach((b,i)=>b.addEventListener('click',()=>{
   const keys=m.children.filter(o=>o.name.startsWith('Key'+i+'_')).slice(-2)
   keys.forEach(o=>o.position.y=-.002);draw();setTimeout(()=>{keys.forEach(o=>o.position.y=0);draw()},160)
  }))
 }
 el.replaceChildren(r.domElement)
 new ResizeObserver(()=>{
  const a=el.clientWidth/el.clientHeight,h=Math.max(span[0],span[1]/a)/2
  Object.assign(camera,{left:-h*a,right:h*a,top:h,bottom:-h});camera.updateProjectionMatrix();r.setSize(el.clientWidth,el.clientHeight);draw()
 }).observe(el)
 change(server?.on?server.scene():f.read());views.push(s=>{change(s);draw()})
}
for(const spec of [['dock',[.67,.45],.28,[.5,.68,1.25]],['pico',[.185,.272],.017,[.035,1.4,.7]],['box',[.49,.58],.115,[.54,.93,1.19]]]){
 if(models[spec[0]])view(...spec).catch(()=>$(spec[0]).textContent='3D unavailable. Use the controls below.')
}
