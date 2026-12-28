'use strict'
/* Connects a page to a server: the window a person uses for it, and the station behind it.
   client.cjs speaks the protocol. The same file is in the three station repositories.
   Until a person connects, all this adds to a page is one line under its footer. */
const {open,browser_store,address}=require('./client.cjs')

const ANSWERS={ready:'READY',held:'HOLD',elsewhere:'ELSEWHERE',unknown:'UNKNOWN',ambiguous:'AMBIGUOUS'}
const EVENTS={'job.presented':'Presented','work.started':'Started','work.paused':'Paused','work.resumed':'Resumed','work.problem':'Problem',
 'work.finished':'Finished','weight.read':'Weight','station.fault':'Reader fault','station.cleared':'Reader recovered'}
const clock=iso=>new Date(iso).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})
const many=(n,one,more=one+'s')=>n+' '+(n===1?one:more)

/* Words with an end, for a sentence after them. */
const sentence=words=>words&&words+(/[.!?…]$/.test(words)?' ':'. ')

/* What a screen shows of an answer: one status word, a tone for its colour and the words beside it.
   Only the tone 'ready' may be green. Read it again for each drawing: an answer runs out. held is the last hold that
   holds() knows of. It stays a hold when it cannot be confirmed, and unsure says that a screen adds NOT CONFIRMED. */
function shown(view,asking=false,held=null){
 if(!view)return null
 const {code,answer,confirmed=false,words,job,as_of}=view,name=job?.label||code.value
 const made=(status,tone,words)=>({status,tone,words,unsure:tone==='unsure',hold:null,name,lines:job?.lines||[],answer,confirmed,job:job?.label||null})
 if(confirmed)return {...made(ANSWERS[answer],{ready:'ready',held:'held'}[answer]||'other',words),hold:answer==='held'?words:null}
 if(held)return {...made('HOLD','held',sentence(held.words)+'Last answer at '+clock(held.as_of)+'.'),unsure:true,hold:held.words,name:job?.label||held.name}
 if(!answer)return asking?made('ASKING','other','Asking the server.'):made('NOT CONFIRMED','unsure','No answer from the server.')
 return made('NOT CONFIRMED','unsure',answer==='not_confirmed'?words:'Last answer at '+clock(as_of)+': '+ANSWERS[answer].toLowerCase()+'. '+words)
}

/* The last hold that was heard of about the code at one place. Only another confirmed answer ends it, so a station that
   can no longer ask still shows a hold as a hold. kept is an earlier one, from before a page was closed. */
function holds(kept=null){
 let held=kept
 return {see(code,view){
  const about=code.kind+' '+code.value
  if(held&&held.about!==about)held=null
  if(view&&view.code.kind+' '+view.code.value===about){
   if(view.answer==='held')held={about,name:view.job?.label||code.value,words:view.words,as_of:view.as_of}
   else if(view.confirmed)held=null
  }
  return held
 }}
}

/* Text cut to a width, after a whole word where one ends near. Whoever draws it gives the measure. */
function cut(text,room,width=t=>[...t].length){
 text=text.replace(/\s+/g,' ').trim()
 if(width(text)<=room)return text
 const letters=[...new Intl.Segmenter().segment(text)].map(s=>s.segment)
 let n=letters.length
 const first=n=>letters.slice(0,n).join('').trimEnd()
 while(n&&width(first(n)+'…')>room)n--
 if(!n)return ''
 const word=letters[n]===' '||letters[n-1]===' '?first(n):first(n).replace(/\s+\S*$/,'')
 return (word.length>first(n).length*.6?word:first(n)).replace(/[\s.,:;]+$/,'')+'…'
}

/* One value that outlives the page, as safe on the disk as the station's own events. */
function memory(name){
 const settled=request=>new Promise((done,fail)=>{
  request.onsuccess=request.oncomplete=()=>done(request.result)
  request.onerror=request.onabort=()=>fail(request.error)
 })
 async function use(how,work){
  const opening=indexedDB.open(name,1)
  opening.onupgradeneeded=()=>opening.result.createObjectStore('kept')
  const db=await settled(opening)
  try{return await work(db.transaction('kept',how,{durability:'strict'}))}finally{db.close()}
 }
 return {
  get:()=>use('readonly',t=>settled(t.objectStore('kept').get('it'))),
  put:value=>use('readwrite',t=>{t.objectStore('kept').put(value,'it');return settled(t)})
 }
}

const STYLE=`
.of-quiet{display:block;margin:14px auto 18px;background:none;border:0;padding:0;color:#526572;font:14px Arial,sans-serif;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.of-link{display:flex;align-items:center;gap:8px;text-align:left}.of-link:before{content:'';flex:none;width:10px;height:10px;border-radius:50%;background:#b9660a}.of-link.ok:before{background:#21966a}.of-link.bad:before{background:#c02f1d}
.of-window{border:0;border-radius:14px;padding:22px;width:min(94vw,520px);max-height:90vh;overflow:auto;color:#192936;font:15px/1.45 Arial,sans-serif}.of-window::backdrop{background:#182a3788}
.of-window h2{margin:0 0 8px;font-size:21px}.of-window h3{margin:18px 0 4px;font-size:15px}.of-window p{margin:8px 0;color:#41525f;font-size:14px}.of-window label{display:block;font-weight:600;font-size:14px;margin-top:12px}.of-window input{display:block;width:100%;margin-top:4px;padding:10px 11px;border:1px solid #b9c5cc;border-radius:8px;font:600 16px monospace;color:inherit}
.of-window nav{display:flex;flex-wrap:wrap;justify-content:flex-start;gap:8px;margin-top:16px}.of-window button{font:600 14px Arial,sans-serif;border:1px solid #ccd5da;border-radius:8px;padding:10px 13px;background:white;color:inherit;cursor:pointer}.of-window button.of-main{background:#182a37;color:white}.of-window button:disabled{opacity:.45}
.of-window .of-key{font:700 22px monospace;letter-spacing:1px;color:#192936;background:#f1f4f5;border-radius:8px;padding:12px;text-align:center}.of-window .of-trouble{color:#a52d14;font-weight:600}
.of-window ul{list-style:none;margin:0;padding:0;font-size:14px;max-height:190px;overflow:auto}.of-window li{display:flex;gap:8px;align-items:center;justify-content:space-between;border-top:1px solid #e1e7e9;padding:7px 0;overflow-wrap:anywhere}.of-window li button{padding:6px 10px}.of-window [hidden]{display:none}`

/* kind names the station and its store. changed is told when there is something to draw. opened is given the
   open station and a memory for it before the station's background work starts. may_leave gives the reason why a
   person cannot disconnect now, or null. */
function connection({kind,name,changed,opened=async()=>{},may_leave=()=>null}){
 const key='openfact-'+kind
 let saved={server:null,stores:{},made:0},station=null,trouble=null
 try{saved={...saved,...JSON.parse(localStorage.getItem(key))}}catch{}
 const save=changes=>{saved={...saved,...changes};localStorage.setItem(key,JSON.stringify(saved))}
 const new_store=server=>save({made:saved.made+1,stores:{...saved.stores,[server]:key+(saved.made?'-'+(saved.made+1):'')}})
 const make=server=>open({server,store:browser_store(saved.stores[server]),name,kind,software:'openfact-'+kind+' 1.0'})
 const tell=()=>{draw();changed()}

 async function use(made){
  await opened(made,memory(saved.stores[made.state().server]+'-page'))
  station=made;trouble=null
  made.changed(tell);tell()
  made.start()
 }
 /* Joins a server with a code, or goes back to one that this page has joined before. */
 async function join(server,code=''){
  if(saved.server)throw Error('Disconnect from '+saved.server+' first.')
  const to=address(server)
  if(!saved.stores[to])new_store(to)
  let made=await make(to)
  try{
   if(made.state().state==='revoked'&&code){await made.close();new_store(to);made=await make(to)}
   const {state}=made.state()
   if(state==='new'||(state==='waiting'&&code))await made.enrol(code)
   save({server:to})
   await use(made)
  }catch(e){save({server:null});await made.close();throw e}
 }
 async function leave(){
  const why=may_leave()
  if(why)throw Error(why)
  await station?.close()
  station=trouble=null
  save({server:null});tell()
 }
 async function resume(){
  while(saved.server&&!station)try{
   const made=await make(saved.server)
   if(!saved.server)return made.close() // disconnected meanwhile
   await use(made).catch(async e=>{await made.close();throw e})
  }catch(e){
   trouble=e.message;tell()
   if(e.code!=='store_held')return
   await new Promise(done=>setTimeout(done,500)) // the page before this one may still be closing
  }
 }

 // ---- The window ----

 const make_node=(tag,className,text)=>Object.assign(document.createElement(tag),{className:className||'',textContent:text||''})
 document.head.append(make_node('style','',STYLE))
 const quiet=make_node('button','of-quiet','Connect to a server'),link=make_node('button','of-link'),box=make_node('dialog','of-window')
 box.innerHTML=`<form><h2>Connect to a server</h2><p>The server says which jobs are ready here, and is told what happens. You need its address, and a code that was made there for this station.</p>
<label>Server address<input name="server" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url" placeholder="https://factory.example"></label>
<label>Code<input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX"></label><p data-is="again">Leave the code empty to go back to a server that this page has joined.</p>
<p class="of-trouble" role="alert"></p><nav><button class="of-main">Connect</button><button type="button" data-do="shut">Cancel</button></nav></form>
<div data-is="open"><h2 data-is="title"></h2><p data-is="about"></p><p class="of-key"></p><p data-is="compare">Compare this with the fingerprint at the server. The same means that the server has this station's key. Then approve it there.</p>
<p class="of-trouble" role="alert"></p><div data-is="refused"><h3>Refused by the server</h3><p>Kept here until you clear them. They are not sent again.</p><ul></ul></div>
<div data-is="waiting"><h3>Waiting to be sent</h3><ul></ul></div><nav><button type="button" class="of-main" data-do="shut">Close</button><button type="button" data-do="leave">Disconnect</button></nav></div>`
 const part=name=>box.querySelector('[data-is="'+name+'"]'),form=box.querySelector('form'),troubles=box.querySelectorAll('.of-trouble')
 let said=''
 quiet.type=link.type='button'
 quiet.onclick=link.onclick=()=>{said='';draw();if(!box.open)box.showModal()}
 for(const b of box.querySelectorAll('[data-do]'))b.onclick=()=>b.dataset.do==='shut'?box.close():leave().then(()=>box.close(),e=>{said=e.message;draw()})
 form.onsubmit=async e=>{
  e.preventDefault()
  const go=form.querySelector('.of-main')
  go.disabled=true;said='';draw()
  try{await join(form.server.value,form.code.value);form.code.value=''}catch(e){said=e.message}
  go.disabled=false;draw()
 }
 document.querySelector('footer').after(quiet);document.querySelector('header').append(link);document.body.append(box)

 function headline(s){
  if(!s)return ['Not open',trouble||'Opening.','bad']
  const place=s.place?s.place.site+' · '+s.place.bench:'no place yet',who='This is '+(s.station?.name||name)+', '+place+', at '+s.server+'.'
  if(s.state==='revoked')return ['Revoked','The server revoked this station. It calls no more.'+(s.waiting?' '+many(s.waiting,'event was','events were')+' never sent and '+(s.waiting===1?'stays':'stay')+' in this browser.':'')+' To join again, disconnect and connect with a new code.','bad']
  if(s.state!=='active')return ['Waiting for approval',who,'']
  if(s.problem?.code==='no_answer')return ['No answer from the server',who+' What happens here is kept and sent later.','']
  return ['Connected',who+' It has been approved.','ok']
 }
 function item(event,why){
  const li=make_node('li'),{type,at,code,data}=event
  li.append(make_node('span','',[clock(at),EVENTS[type],code?.value,data.words,data.net_g===undefined?'':data.net_g+' g net',why].filter(Boolean).join(' · ')))
  return li
 }
 function draw(){
  const on=Boolean(saved.server),s=station?.state(),[title,about,tone]=headline(s)
  quiet.hidden=on;link.hidden=!on
  quiet.style.display=on?'none':'';link.style.display=on?'':'none'
  link.className='of-link '+tone
  link.textContent=[title,s?.waiting&&s.waiting+' to send',s?.refused&&s.refused+' refused'].filter(Boolean).join(' · ')
  form.hidden=on;part('open').hidden=!on;part('again').hidden=!Object.keys(saved.stores).length
  troubles.forEach(p=>p.textContent=said||(s?.full?'This station holds 10,000 events it could not send. It records no more until it can.':s?.problem&&s.problem.code!=='no_answer'?s.problem.words:''))
  if(!on)return
  part('title').textContent=title;part('about').textContent=about
  box.querySelector('.of-key').textContent=s?.fingerprint||'';box.querySelector('.of-key').hidden=!s||s.state==='revoked'
  part('compare').hidden=s?.state!=='waiting'
  for(const [name,list] of [['refused',station?.refused()||[]],['waiting',station?.waiting()||[]]]){
   part(name).hidden=!list.length
   const ids=list.map(e=>(e.event||e).id).join()
   if(!box.open||part(name).dataset.ids===ids)continue // no button goes from under a finger
   part(name).dataset.ids=ids
   part(name).querySelector('ul').replaceChildren(...list.slice(0,50).map(e=>{
    if(name==='waiting')return item(e)
    const li=item(e.event,e.words||e.code),b=make_node('button','','Clear')
    b.type='button';b.onclick=()=>station.clear_refused(e.event.id).catch(e=>{said=e.message;draw()});li.append(b)
    return li
   }),...(list.length>50?[make_node('li','','and '+(list.length-50)+' more')]:[]))
  }
 }

 /* What a browser test calls in the place of a person, the same on each page. */
 const real_fetch=globalThis.fetch
 const hands={
  async connect({server,code}){await join(server,code);return hands.state()},
  disconnect:leave,
  state:()=>station?.state()||null,
  waiting:()=>station.waiting(),refused:()=>station.refused(),clear_refused:id=>station.clear_refused(id),
  /* network(false) is the cable pulled out of this page, network(true) puts it back. */
  network(on){globalThis.fetch=on?real_fetch:()=>Promise.reject(TypeError('The network is unplugged.'))}
 }
 draw()
 return {get on(){return Boolean(saved.server)},get station(){return station},get trouble(){return trouble},resume,hands}
}
module.exports={connection,shown,holds,sentence,cut,memory,clock,many,EVENTS}
