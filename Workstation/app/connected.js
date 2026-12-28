/* The workstation page while a server decides: what is drawn, and what a press or a code does. */
import {connection,clock,cut,EVENTS} from './connect.cjs'
import {bench,code_of} from './work.cjs'
import {qr} from './qr.cjs'
const $=id=>document.getElementById(id)
const OFFERS={cancel:'Keep working',confirm:'Confirm finish',resolve:'Resolve issue and pause',unconfirmed:'Start without a confirmed status',keep_tag:'Leave the tag as it is',replace:'Put it on this job'}
const COLOURS={held:['#ff7566'],unsure:['#142230','#f8f7ef']} // the others as the page draws them on its own

/* Fills a part of the page only when what it shows has changed, so that no button goes from under a finger. */
function fill(el,shows,build){
 const key=JSON.stringify(shows)
 if(el.dataset.shows===key)return
 el.dataset.shows=key;el.replaceChildren(...build())
}
function node(tag,text,more={}){return Object.assign(document.createElement(tag),{textContent:text,...more})}

/* views draws the model, metrics the three times, idle the page on its own. */
export function connected({views,metrics,idle}){
 let desk=null
 const link=connection({kind:'workstation',name:'Workstation',changed:draw,
  opened(station,memory){desk=bench(station,memory,draw);return desk.resume()},
  may_leave:()=>desk?.working()?'Finish the work before you disconnect.':null})
 const quietly=promise=>promise.catch(()=>{}) // bench has already said what is wrong
 const act=(action,value)=>quietly(desk?desk.act(action,value):Promise.resolve())
 const button=(id,title,action=id)=>node('button',title,{id,type:'button',onclick:()=>act(action)})

 function person(v){
  if(v.person)return [node('span','Signed in: '+v.person.name),button('sign_out','Sign out')]
  if(!v.sign_in)return v.offers.includes('sign_in')||!v.offers.length?[node('span','Nobody is signed in.'),button('sign_in','Sign in')]:[]
  const {url,check}=v.sign_in,rows=qr(url),text=node('div',''),out=[]
  if(rows){
   const c=node('canvas','',{width:rows.length+8,height:rows.length+8}),ctx=c.getContext('2d')
   c.setAttribute('role','img');c.setAttribute('aria-label','Code to scan with a phone')
   ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black'
   rows.forEach((row,y)=>row.forEach((on,x)=>on&&ctx.fillRect(x+4,y+4,1,1)))
   out.push(c)
  }
  text.append(node('b',check,{className:'check'}),node('p','Open this address on your phone. Sign in only if it shows the same digits and the name '+(v.station?.name||'of this station')+'.'),node('p',url,{className:'url'}),button('stop_sign_in','Cancel','sign_out'))
  return [...out,text]
 }
 function scene(){ // what the screen on the model shows
  const v=desk&&link.station?desk.read():{status:'NOT OPEN',tone:'held',message:link.trouble||'Opening.',name:'',words:''}
  const a=v.asked,[colour,ink]=COLOURS[v.tone]||[]
  return {bench:v.place?.bench||v.station?.name||'Workstation',status:v.status+(v.unsure?' · NOT CONFIRMED':''),name:v.name||(v.status==='IDLE'?'Present tag or barcode':v.message),words:a?.hold?a.hold:a?.tone==='unsure'&&!a.answer?'No answer':v.work&&a?.confirmed&&a.answer!=='ready'?a.status+': '+a.words:v.name?v.words||v.message:'',colour,ink}
 }
 function draw(){
  document.body.classList.toggle('server',link.on)
  if(!link.on){desk=null;return idle()}
  const s=link.station,v=desk&&s&&desk.read()
  $('code').placeholder='Scan or type a code'
  $('title').textContent=v?.station?.name||'Workstation'
  $('mode').textContent=v?.place?v.place.site+' · '+v.place.bench:'Connected · No place yet'
  $('where').textContent=v?.place?.bench||'This bench'
  $('state').textContent=v?v.status:'NOT OPEN';$('state').className=v?{ready:'ok'}[v.tone]||v.tone:'held'
  $('sure').hidden=!v?.unsure;$('guide').classList.toggle('stop',Boolean(v?.work&&v.asked?.hold))
  $('message').textContent=v?v.message:link.trouble||'Opening.'
  $('summary').textContent=v?cut(v.name,40):''
  for(const [i,id] of ['problem','pause','green'].entries())document.querySelectorAll('#steps button')[i].disabled=!v?.can[id]
  views.forEach(fn=>fn(scene()))
  if(!v)return
  $('green').textContent=v.green
  metrics(v)
  fill($('extra'),v.offers,()=>v.offers.map(id=>button(id,OFFERS[id])))
  if($('problem').hidden&&v.reporting){$('words').value='';$('problem').hidden=false;$('words').focus()}
  $('problem').hidden=!v.reporting
  $('note').textContent=v.note;$('note').hidden=!v.note
  fill($('job'),[v.name,v.lines,v.words,v.status],()=>v.name?[node('h3',v.name),node('p',v.words),...v.lines.map(line=>node('p',line,{className:'line'}))]:[node('p','Present a tag or scan a code to see what this bench does with the job.')])
  fill($('who'),[v.person?.name,v.sign_in,v.offers.length,v.station?.name],()=>person({...v,offers:s.state().offers}))
  const q=v.queue
  fill($('next'),q&&[q.jobs,q.confirmed],()=>q?[node('small','Next at this bench'+(q.confirmed?'':' · Not confirmed')),...(q.jobs.length?[]:[node('p','Nothing is planned.')]),
   ...q.jobs.map(j=>{const p=node('p',(q.confirmed?{held:'HOLD'}[j.answer]||j.answer.replace('_',' ').toUpperCase():'')+' '+j.words);p.prepend(node('b',j.label+' '));return p})]:[])
  $('spareGo').disabled=!v.person||v.phase!==null
  $('total').textContent=v.sent+' sent · '+v.waiting+' waiting · '+v.refused+' refused'
  const latest=v.events.slice(-5).reverse()
  fill($('events'),latest.map(e=>e.id),()=>latest.map(e=>{
   const li=node('li','')
   for(const [tag,text] of [['time',clock(e.at)],['span',e.code?.value||''],['span',e.person&&v.person?.session===e.person?v.person.name:''],['b',EVENTS[e.type]+(e.data.words?': '+e.data.words:'')]])li.append(node(tag,text))
   return li
  }))
 }

 let began=0
 $('code').addEventListener('input',()=>{if($('code').value.length<2)began=performance.now()})
 $('problem').onsubmit=e=>{e.preventDefault();act('report',$('words').value)}
 $('spare').onsubmit=e=>{e.preventDefault();act('spare',code_of($('spareJob').value)).then(()=>{if(desk?.read().spare)$('spareJob').value=''})}
 setInterval(()=>{if(link.on)draw()},500)

 /* What a browser test calls in the place of a person: Workstation/README.md lists them. */
 const say=e=>{throw e}
 const ready=()=>desk&&link.station?desk:say(Error(link.trouble||'No server is set.'))
 const look=()=>{
  if(!desk||!link.station)return {state:null,status:link.on?'NOT OPEN':null,trouble:link.trouble}
  const v=desk.read(),{state,fingerprint,waiting,refused,sent,status,tone,unsure,message,note,name,lines,words,phase,work,times,offers,can,sign_in,queue}=v
  return {state,fingerprint,waiting,refused,sent,person:v.person?.name||null,answer:v.asked?.answer||null,confirmed:Boolean(v.asked?.confirmed),job:v.asked?.job||null,
   status,tone,unsure,message,note,name,lines,words,phase,work,times,offers,can,sign_in,queue:queue&&{jobs:queue.jobs,confirmed:queue.confirmed}}
 }
 const then=promise=>promise.then(look)
 window.openfact={...link.hands,look,
  present:code=>then(ready().present(code)),press:key=>then(ready().act(key)),choose:id=>then(ready().act(id)),report:words=>then(ready().act('report',words)),
  sign_in:async()=>{await ready().act('sign_in');return look().sign_in},sign_out:()=>then(ready().act('sign_out')),
  async tag(tag,job,replace=false){
   if(!replace||!ready().read().clash){
    await ready().act('spare',job)
    await ready().present({kind:'tag',value:tag}).catch(e=>{if(!replace||e.code!=='tag_in_use')throw e})
   }
   if(replace&&ready().read().clash)await ready().act('replace')
   return look()
  }}
 return {get on(){return link.on},act,scene,draw,
  start(){if(link.on){draw();link.resume()}},
  scan(value){quietly(desk?desk.present(code_of(value,performance.now()-began)):Promise.resolve())},
  tag(value){quietly(desk?desk.present({kind:'tag',value}):Promise.resolve())}}
}
