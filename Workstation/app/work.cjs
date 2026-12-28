'use strict'
/* Work at one bench when a server decides. terminal.cjs is the page on its own; nothing of it is used here.
   station is an open station of client.cjs. memory keeps the work under way: get() and put(value). A page that is
   closed in the middle of work goes on with it, with its own ID and times. */
const {ulid}=require('./client.cjs')
const {shown,holds,sentence}=require('./connect.cjs')
const PHASES=['RUNNING','PAUSED','PROBLEM']
const LEADS={'work.started':'RUNNING','work.paused':'PAUSED','work.resumed':'RUNNING','work.problem':'PROBLEM','work.finished':'FINISHED'}
const NOTICE=10000 // milliseconds a passing notice stays
const DOING={RUNNING:'Work in progress. Pause, report a problem or finish.',PAUSED:'Press Resume when work goes on.',PROBLEM:'Resolve the problem on the screen before you go on.',
 reporting:'Say what is wrong, in your own words.',finishing:'Confirm on the screen that the work is finished.'}
/* The same under a hold, after its reason. The person decides: nothing here is stopped. */
const HELD={RUNNING:'Pause the work and ask before you go on.',PAUSED:'The work is paused. Ask before you go on.',PROBLEM:'Resolve the problem on the screen, and ask before you go on.',
 reporting:DOING.reporting,finishing:DOING.finishing}

/* A scanner types a code much faster than a person. */
const how=(value,ms)=>value.length>3&&ms/value.length<30?'barcode':'typed'
/* What came in at the job field: a code, or a tag written as the reader prints it. */
function code_of(value,ms=Infinity){
 value=value.trim()
 const tag=value.toUpperCase().match(/^TAG:([0-9A-F :\-]+)$/)?.[1].replace(/[ :\-]/g,'')
 return tag?{kind:'tag',value:tag}:value?{kind:how(value,ms),value}:null
}
class Refusal extends Error{constructor(code,words){super(words);this.code=code}}

function bench(station,memory,changed=()=>{},clock=Date.now){
 let work=null // {id, code, name, lines, phase, since, times}
 let code=null,name='',asking=0,finished=null
 let finishing=false,reporting=false // the two steps that a person confirms on the screen
 let spare=null,clash=null // a job that waits for a tag, and a tag that is on another job
 let notice=null,last=Promise.resolve()
 // Retain each unresolved hold even when another clipboard is presented.
 const heldByCode=new Map()
 let hold=null
 const events=[] // of this page, for its history

 const say=words=>{notice=words&&{words,until:clock()+NOTICE}}
 /* One thing at a time, in the order that a person did them. What cannot be done is said, and thrown. */
 function turn(fn){
  const mine=last.then(async()=>{say(null);try{return await fn()}catch(e){say(e.message);throw e}finally{changed()}})
  last=mine.catch(()=>{})
  return mine
 }
 const times=(w,now)=>w.times.map((t,i)=>PHASES[i]===w.phase?t+Math.max(0,now-w.since):t)
 async function record(type,given){
  const event=await station.record(type,given)
  events.push(event)
  return event
 }

 /* What is about to be recorded is written down first. If the page closes before it hears that the event was
    recorded, resume() finds that the station has one event more. */
 const count=()=>{const {waiting,refused,sent}=station.state();return waiting+refused+sent}
 const kept=()=>({work,hold,holds:[...heldByCode.values()]})
 async function step(type,more={},from=work){
  const now=clock(),next={...from,phase:LEADS[type],since:now,times:times(from,now)}
  await memory.put({...kept(),doing:{type,next},before:station.waiting().at(-1)?.id||null,count:count()})
  try{await record(type,{code:next.code,work:next.id,...more})}
  catch(e){await memory.put(kept());throw e}
  settle(next)
  await memory.put(kept())
 }
 function settle(next){
  finishing=reporting=false
  work=next.phase==='FINISHED'?null:next
  if(work)return
  finished=next;code=null
  station.clear()
 }
 async function resume(){
  const had=await memory.get()
  if(had){
   work=had.work
   for(const known of had.holds||[])heldByCode.set(known.about,known)
   if(had.hold)heldByCode.set(had.hold.about,had.hold)
   hold=work&&had.hold||null
   const {doing}=had,event=doing&&station.waiting().at(-1)
   if(doing&&(count()>had.count||(event&&event.id!==had.before&&event.type===doing.type))){settle(doing.next);await memory.put(kept())}
   if(work){code=work.code;name=work.name;ask()}
  }
  // What is next is asked for as soon as the server offers it; the client goes on asking.
  let asked=false
  const tend=()=>{const {state,offers}=station.state();if(!asked&&state==='active'&&offers.includes('queue')){asked=true;station.queue().catch(()=>{})}}
  station.changed(()=>{mind();tend()});tend()
 }

 /* Keeps the newest hold, through a closed page too, and says once that it was released during work. */
 function mind(){
  if(!code){hold=null;return}
  const view=station.answer(),key=code.kind+' '+code.value
  const prior=heldByCode.get(key)||null
  hold=holds(prior).see(code,view)
  if(prior===hold||(prior&&hold&&prior.words===hold.words&&prior.name===hold.name&&prior.as_of===hold.as_of))return
  if(hold)heldByCode.set(key,hold)
  else heldByCode.delete(key)
  if(work&&prior&&!hold&&view?.answer==='ready')notice={words:'The hold was released.',until:clock()+NOTICE,leads:true}
  last=last.then(()=>memory.put(kept())).catch(()=>say('Could not save the hold history. Check local storage before changing jobs.'))
 }
 function ask(){
  asking++
  station.ask(code).catch(e=>say(e.message)).finally(()=>{asking--;changed()})
 }
 const active=()=>{
  const {state}=station.state()
  if(state==='revoked')throw new Refusal('station_revoked','The server revoked this station. No new work can start here.')
  if(state!=='active')throw new Refusal('station_waiting','This station waits for approval at the server.')
 }
 const same=(a,b)=>a&&b&&a.kind===b.kind&&a.value===b.value

 const present=given=>turn(async()=>{
  if(!given)throw new Refusal('invalid','Scan or type a code.')
  if(work&&!same(given,work.code))throw new Refusal('working','Finish the current work before changing jobs.')
  if(work)return ask()
  active()
  if(spare){
   if(given.kind!=='tag')throw new Refusal('invalid','Present a tag, or stop putting one on a job.')
   return put(given.value,spare,false)
  }
  clash=finished=null
  code=given;name=given.value
  ask() // the status is shown even when the station is too full to record that it was asked for
  await record('job.presented',{code})
 })
 async function put(tag,job,replace){
  try{await station.tag(tag,job,replace)}
  catch(e){if(e.code==='tag_in_use')clash={tag,job};throw e}
  spare=clash=finished=null
  code={kind:'tag',value:tag};name=tag
  say('Tag '+tag+' is now on '+(station.answer()?.job?.label||'job '+job.value)+'.')
 }

 const at=phase=>work?.phase===phase
 const refuse=()=>{throw new Refusal('not_now',read().message)}
 const actions={
  problem(){if(!work||at('PROBLEM'))refuse();finishing=false;reporting=true},
  report(words=''){
   words=words.trim()
   if(!reporting)refuse()
   if(!words)throw new Refusal('invalid','Say in a few words what is wrong.')
   return step('work.problem',{data:{words:[...words].slice(0,200).join('')}})
  },
  pause(){return at('RUNNING')?step('work.paused'):refuse()},
  resolve(){return at('PROBLEM')?step('work.paused'):refuse()},
  green(){
   if(reporting||finishing||at('PROBLEM'))refuse()
   if(at('RUNNING')){finishing=true;return}
   return at('PAUSED')?step('work.resumed'):start(false)
  },
  unconfirmed(){return start(true)},
  cancel(){finishing=reporting=false},
  confirm(){return finishing&&at('RUNNING')?step('work.finished'):refuse()},
  spare(job){
   if(work)throw new Refusal('working','Finish the current work first.')
   if(!job)throw new Refusal('invalid','Enter the job that the tag goes on.')
   if(job.kind==='tag')throw new Refusal('invalid','Enter the number of the job, not a tag.')
   if(!station.state().person)throw new Refusal('person_needed','Sign in to put a tag on a job.')
   spare=job;clash=null
  },
  replace(){return clash?put(clash.tag,clash.job,true):refuse()},
  keep_tag(){spare=clash=null},
  sign_in(){return station.sign_in()},
  sign_out(){
   if(work)throw new Refusal('working','Finish the work before signing out.')
   spare=clash=null
   return station.sign_out()
  }
 }
 function start(unconfirmed){
  if(work)refuse()
  active()
  mind()
  if(hold)throw new Refusal('not_ready','HOLD. '+hold.words)
  const view=station.answer()
  if(!same(code,view?.code))throw new Refusal('invalid','Present a tag or scan a code first.')
  const s=shown(view,asking>0,hold)
  if(!code||!s)throw new Refusal('invalid','Present a tag or scan a code first.')
  if(!station.state().person)throw new Refusal('person_needed','Sign in to start work.')
  if(s.confirmed&&s.answer!=='ready')throw new Refusal('not_ready',s.status+'. '+s.words)
  if(!s.confirmed&&!unconfirmed)throw new Refusal('not_confirmed','The status is not confirmed. Choose on the screen to start without it.')
  return step('work.started',{unconfirmed:!s.confirmed},{id:ulid(station.now()),code,name:s.name,lines:s.lines,phase:null,since:clock(),times:[0,0,0]})
 }

 /* Everything the page draws. Read it again for each drawing. */
 function read(now=clock()){
  mind()
  const s=station.state(),answer=code&&shown(station.answer()||(hold&&{code,answer:null}),asking>0,hold),{person}=s
  const ready=Boolean(answer&&answer.tone==='ready'),unsure=Boolean(answer&&answer.unsure&&!work)
  const made={...s,work:work&&work.id,phase:work?.phase||null,asked:answer,queue:station.jobs(),events,note:'',
   name:work?.name||answer?.name||(finished?finished.name:''),lines:(answer?.lines.length?answer.lines:work?.lines)||[],words:answer?.words||'',unsure:Boolean(answer?.unsure&&answer.hold!==null),
   times:work?times(work,now):finished?.times||[0,0,0],finishing,reporting,spare,clash}
  const show=(status,tone,message)=>Object.assign(made,{status,tone,message})
  if(work){
   const doing=reporting?'reporting':finishing?'finishing':work.phase
   if(hold)show('HOLD','held',sentence(hold.words)+HELD[doing])
   else show({reporting:'PROBLEM?',finishing:'CONFIRM'}[doing]||doing,reporting||at('PROBLEM')?'held':'other',DOING[doing])
   if(!person)made.note='Nobody is signed in. Sign in to pause or finish this work.'
   else if(hold)made.note=answer.unsure?'Not confirmed. '+answer.words:''
   else if(answer&&answer.tone!=='ready')made.note=answer.unsure?'Status not confirmed. '+answer.words:answer.confirmed?'The server now says '+answer.status+'. '+answer.words:''
  }else if(s.state==='revoked')show('REVOKED','held','The server revoked this station. No new work can start here.')
  else if(s.state!=='active')show('WAITING','other','Waiting for approval at the server. Fingerprint '+s.fingerprint)
  else if(clash)show('TAG IN USE','held','Tag '+clash.tag+' is on unfinished work. Put it on job '+clash.job.value+' all the same?')
  else if(spare)show('PRESENT TAG','other','Present the spare tag for job '+spare.value+'.')
  else if(answer)show(answer.status,answer.tone,answer.tone==='ready'?(person?'Press Start to begin.':'Sign in to start.'):answer.unsure&&!hold?'You can start without a confirmed status, if you choose to.':hold?(answer.unsure?sentence(hold.words)+'Ask before you start.':answer.words):answer.words)
  else if(finished)show('FINISHED','other','Recorded. Present the next job.')
  else show('IDLE','other','Present a tag or scan a code.')
  if(unsure&&!hold&&!clash&&!spare&&!person)made.message='Sign in to start without a confirmed status.'
  if(notice&&notice.until>now){
   if(work&&hold)made.note=[notice.words,made.note].filter(Boolean).join(' ') // the hold keeps its place
   else made.message=notice.leads?notice.words+' '+made.message:notice.words
  }
  made.can={problem:Boolean(work&&person&&!at('PROBLEM')&&!reporting),pause:Boolean(at('RUNNING')&&person&&!reporting),
   green:Boolean(person&&!finishing&&!reporting&&!clash&&!spare&&(at('RUNNING')||at('PAUSED')||(!work&&ready&&s.state==='active')))}
  made.green=at('PAUSED')?'Resume':at('RUNNING')?'Finish':'Start'
  made.offers=!person?(clash||spare?['keep_tag']:[]):finishing?['cancel','confirm']:reporting?['cancel']:at('PROBLEM')?['resolve']:clash?['keep_tag','replace']:spare?['keep_tag']:unsure&&!hold&&s.state==='active'?['unconfirmed']:[]
  return made
 }
 return {read,resume,present,act:(action,value)=>turn(()=>actions[action](value)),working:()=>Boolean(work)}
}
module.exports={bench,code_of}
