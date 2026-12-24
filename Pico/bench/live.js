import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {move,stations} from '../../flow.js'

const $=s=>document.querySelector(s), keys=[...document.querySelectorAll('.station')]
const sessions=[{events:[],log:[]},{events:[],log:[]}]
let busy=false,reader=null,animate=()=>{}
function store(){return sessions[Number(busy)]}
function update(msg='',warning=false){
 const job=$('#job').value
 const {events,log}=store()
 const count=events.filter(e=>e.job===job).length
 $('#status').textContent=msg||(count===3?'Route complete.':'Next stop is '+stations[count]+'.')
 $('#status').className=warning?'warn':''
 $('#count').textContent=count+' / 3'
 keys.forEach((b,i)=>{b.disabled=busy;b.classList.toggle('next',count===i);b.querySelector('small').textContent=i<count?'Recorded':i===count?'Next':'Waiting'})
 $('#save').disabled=!events.length
 $('#log').replaceChildren(...log.slice(0,20).map(([text,err])=>{
  const li=document.createElement('li');li.textContent=text;li.className=err?'warn':'';return li
 }))
}
function press(i){
 const {events,log}=store(),job=$('#job').value
 const error=move(events,job,stations[i])?.replace(/^Scan at /,'Press ')
 animate(i)
 log.unshift([job+' · '+stations[i]+' · '+(error?'Rejected · '+error:'Arrival recorded'),!!error])
 update(error||stations[i]+' recorded. '+(i===2?'Route complete.':'Next up is '+stations[i+1]+'.'),!!error)
}
keys.forEach((b,i)=>b.onclick=()=>{if(!busy)press(i)})
$('#job').onchange=()=>update()
$('#reset').onclick=()=>{
 if(store().log.length&&!confirm('Clear all ten job cards and history in this mode? Export first to keep accepted arrivals.'))return
 sessions[Number(busy)]={events:[],log:[]};update()
}
$('#save').onclick=()=>{
 const csv=['job,station,utc',...store().events.slice().reverse().map(e=>[e.job,e.station,e.at].join(','))].join('\r\n')
 const a=document.createElement('a');a.download=(busy?'pico-usb':'pico-demo')+'.csv'
 a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}

function status(text){$('#mode').textContent=text}
const usb=$('#usb')
function mode(real){
 busy=real;update()
 $('#hint').textContent=busy?'Select a job and press a physical switch. Virtual inputs are disabled.':'Press a 3D button or use the station list. Drag to rotate and scroll to zoom.'
}
$('#usb').onclick=async()=>{
 if(reader){usb.disabled=true;try{await reader.cancel()}catch{}return}
 if(busy){mode(false);usb.textContent='Connect Pico via USB';status('Simulator · Export before closing the tab');return}
 if(!navigator.serial)return status('USB requires desktop Chrome or Edge on localhost or HTTPS. Simulator active.')
 usb.disabled=true
 let port
 try{
  port=await navigator.serial.requestPort()
  await port.open({baudRate:115200})
  reader=port.readable.getReader()
  mode(true);usb.disabled=false;usb.textContent='Disconnect Pico'
  status('Pico USB · Export before closing the tab')
  let line='',overflow=false
  const decoder=new TextDecoder()
  while(true){
   const {value,done}=await reader.read()
   if(done)break
   for(const ch of decoder.decode(value,{stream:true})){
    if(ch==='\n'){
     const message=line.replace(/\r$/,'')
     if(!overflow&&/^STEP:[012]$/.test(message))press(Number(message.at(-1)))
     else if(!overflow&&message.startsWith('ERROR:'))update(message.slice(6),true)
     line='';overflow=false
    }else if(line.length>=128)overflow=true
    else line+=ch
   }
  }
 }catch(err){status('USB · '+err.message)}
 finally{
  usb.disabled=true;reader?.releaseLock();reader=null
  try{await port?.close()}catch{}
  usb.disabled=false
  if(busy){status('USB disconnected · Export your results or return to the simulator.');usb.textContent='Return to simulator'}
 }
}
update()
function fallback(){
 $('#home').hidden=true
 $('main').textContent='3D unavailable. Use the station buttons below.'
}
try{init()}catch{fallback()}
function init(){
const viewer=document.querySelector('main'),scene=new T.Scene(),camera=new T.PerspectiveCamera(29,1,.001,100),render=new T.WebGLRenderer({antialias:true,alpha:true})
viewer.appendChild(render.domElement)
render.setPixelRatio(Math.min(devicePixelRatio,2))
const controls=new OrbitControls(camera,render.domElement)
const pm=new T.PMREMGenerator(render)
scene.environment=pm.fromScene(new RoomEnvironment(),.04).texture
scene.environmentIntensity=.55
const light=new T.DirectionalLight(0xffffff,2.1)
light.position.set(1,3,2)
scene.add(light,new T.HemisphereLight(0xfffdfa,0xa2adbf,.66))
const loader=new GLTFLoader()
let current
function draw(){render.render(scene,camera)}
controls.addEventListener('change',draw)
function size(){camera.aspect=viewer.clientWidth/viewer.clientHeight;camera.updateProjectionMatrix();render.setSize(viewer.clientWidth,viewer.clientHeight);draw()}
new ResizeObserver(size).observe(viewer)
let last=0
function home(){
 camera.position.set(.078,.21,.225).normalize().multiplyScalar(.186/Math.tan(.253)/2/Math.min(1.27,Math.max(.52,camera.aspect)))
 controls.target.set(0,0,0)
 controls.update();draw()
}
controls.minDistance=.09;controls.maxDistance=.75
$('#home').onclick=home
const ray=new T.Raycaster()
function hit(e){
 if(!current)return -1
 const r=viewer.getBoundingClientRect()
 ray.setFromCamera({x:(e.clientX-r.left)*2/r.width-1,y:1-(e.clientY-r.top)*2/r.height},camera)
 const name=ray.intersectObject(current,true)[0]?.object.name||''
 return /^Key[012]_/.test(name)?Number(name[3]):-1
}
viewer.onpointerdown=e=>last=[e.clientX,e.clientY]
viewer.onpointermove=e=>render.domElement.style.cursor=hit(e)>=0?'pointer':'grab'
viewer.onpointerup=e=>{if(last&&e.button===0&&Math.hypot(e.clientX-last[0],e.clientY-last[1])<6){let i=hit(e);if(i>=0&&i<3&&!busy)press(i)}}
size();home()
loader.parse(Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer,'',g=>{
 current=g.scene

 current.position.y=-.015
 scene.add(current);draw()
 animate=i=>{
  const parts=current.children.filter(o=>o.name.startsWith('Key'+i+'_')).slice(-2)
  parts.forEach(o=>o.position.y=-.0015);draw()
  setTimeout(()=>{parts.forEach(o=>o.position.y=0);draw()},160)
 }
},()=>fallback())
window.addEventListener('resize',()=>{size();home()})
}
