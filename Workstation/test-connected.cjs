'use strict'
/* Tests of the workstation when it is connected: app/work.cjs on the real client, against a small server here. */
const {test}=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {createHash}=require('node:crypto')
const {open,folder_store}=require('./app/client.cjs')
const {bench,code_of}=require('./app/work.cjs')
const {cut,shown,holds}=require('./app/connect.cjs')
const {qr}=require('./app/qr.cjs')

/* Just enough of a server. answers are by code; s.down cuts every connection. */
async function server(t){
 const s={answers:{},events:[],down:false,lasts:30,tags:[],in_use:false}
 const time=(seconds=0)=>new Date(Date.now()+seconds*1000).toISOString()
 const answer=value=>{const [a,words='Cut the frame rails']=s.answers[value]||['unknown','No job has this code.'];return {id:'an-1',answer:a,words,job:a==='unknown'?null:{label:'Job 14284',lines:['4 × 650 mm']},as_of:time(),valid_until:time(s.lasts),ask_again_seconds:5}}
 const web=http.createServer(async(req,res)=>{
  const parts=[];for await(const p of req)parts.push(p)
  if(s.down)return req.socket.destroy()
  const what=req.url.slice('/api/stations/v1'.length),body=parts.length?JSON.parse(Buffer.concat(parts)):null
  const send=(status,body)=>res.writeHead(status,{'Content-Type':'application/json'}).end(body&&JSON.stringify(body))
  const refuse=(status,code,words)=>send(status,{error:{code,words,server_time:time()}})
  if(what==='/enrol')return send(202,{state:'waiting',fingerprint:createHash('sha256').update(Buffer.from(body.public_key,'base64')).digest('hex').slice(0,16).match(/.{4}/g).join(' '),station:{id:'st-1',name:body.name}})
  if(what==='/me')return send(200,{state:s.state||'active',station:{id:'st-1',name:'Bench'},place:{site:'Unit 4',bench:'CUT-01'},heartbeat_seconds:30,offers:['status','queue','tags','sign_in'],send_again_after:null,server_time:time()})
  if(what==='/events'){s.events.push(...body.events.filter(e=>!s.events.some(x=>x.id===e.id)));return send(200,{results:body.events.map(e=>({id:e.id,result:'accepted',code:null,words:null})),server_time:time()})}
  if(what==='/status')return send(200,answer(body.code.value))
  if(what==='/queue')return send(200,{jobs:[{label:'Job 14285',answer:'ready',words:'6 kits'}],as_of:time(),valid_until:time(30),ask_again_seconds:30})
  if(what==='/sign-ins')return send(201,{id:'in-1',url:'https://factory.example/sign-in/in-1',check:'47',expires_at:time(300),ask_again_seconds:1})
  if(what==='/sign-ins/in-1')return send(200,{state:'signed_in',person:{name:'OP-01',session:'ses-1',ends_at:time(3600)}})
  if(what==='/sign-outs')return send(204)
  if(what==='/tags'){s.tags.push(body);return s.in_use&&!body.replace?refuse(422,'tag_in_use','This tag is on unfinished work.'):send(200,answer('01020306'))}
 })
 await new Promise(done=>web.listen(0,'127.0.0.1',done))
 t.after(()=>{web.closeAllConnections();web.close()})
 s.url='http://127.0.0.1:'+web.address().port
 return s
}
/* A page: a station, its memory and the bench. close() is the page closed without warning. */
async function page(t,s,folder,memory,clock=()=>Date.now()){
 const station=await open({server:s.url,store:folder_store(folder),name:'Bench',kind:'workstation',software:'test'})
 if(station.state().state==='new')await station.enrol('7K3MQ2X9RT4V')
 if(station.state().state==='waiting')await station.me()
 const b=bench(station,memory,()=>{},clock)
 await b.resume()
 station.start()
 t.after(()=>station.close())
 return {station,b,go:b.act,look:b.read}
}
const memory=()=>{const kept={value:undefined,get:async()=>kept.value&&structuredClone(kept.value),put:async v=>{kept.value=structuredClone(v)}};return kept}
async function set(t,answers={'01020306':['ready']}){
 const s=await server(t),folder=fs.mkdtempSync('/tmp/of-w-')
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true}))
 Object.assign(s.answers,answers)
 const kept=memory()
 return {s,folder,kept,p:await page(t,s,folder,kept)}
}
async function until(test){for(let i=0;i<200;i++){if(test())return;await new Promise(done=>setTimeout(done,25))}assert.fail('did not happen: '+test)}
const TAG={kind:'tag',value:'01020306'}
const sign_in=async p=>{await p.go('sign_in');await p.station.check_sign_in()}
const kinds=s=>s.events.map(e=>e.type)

test('work from start to finish, confirmed on the screen',async t=>{
 const {s,p}=await set(t)
 assert.equal(p.look().status,'IDLE')
 await p.b.present(TAG)
 await until(()=>p.look().status==='READY')
 assert.deepEqual([p.look().name,p.look().lines,p.look().can.green,p.look().message],['Job 14284',['4 × 650 mm'],false,'Sign in to start.'])
 await assert.rejects(p.go('green'),{code:'person_needed'})
 await sign_in(p)
 await p.go('green');await p.go('pause');await p.go('green');await p.go('problem')
 assert.deepEqual([p.look().status,p.look().phase,p.look().offers],['PROBLEM?','RUNNING',['cancel']])
 await assert.rejects(p.go('report','  '),{code:'invalid'})
 await p.go('report',' Saw blade blunt ')
 await assert.rejects(p.go('green'),{code:'not_now'})
 await p.go('resolve');await p.go('green')
 await assert.rejects(p.go('confirm'),{code:'not_now'})
 await p.go('green')
 assert.deepEqual([p.look().status,p.look().offers],['CONFIRM',['cancel','confirm']])
 await p.go('cancel');await p.go('green');await p.go('confirm')
 assert.deepEqual([p.look().status,p.look().work,p.station.answer()],['FINISHED',null,null])
 await until(()=>s.events.length===8)
 assert.deepEqual(kinds(s),['job.presented','work.started','work.paused','work.resumed','work.problem','work.paused','work.resumed','work.finished'])
 assert.equal(new Set(s.events.slice(1).map(e=>e.work)).size,1)
 assert.equal(s.events[4].data.words,'Saw blade blunt')
 assert.deepEqual(s.events[1].told,{answer:'ready',confirmed:true})
 assert(s.events.slice(1).every(e=>e.code.value===TAG.value&&e.person==='ses-1'))
})
test('held, elsewhere and unknown jobs do not start, not even by choice',async t=>{
 const {p}=await set(t,{'01020305':['held','Inspection hold'],'0102030A':['elsewhere','At ASM-02 next']})
 await sign_in(p)
 for(const [value,status] of [['01020305','HOLD'],['0102030A','ELSEWHERE'],['FF','UNKNOWN']]){
  await p.b.present({kind:'tag',value});await until(()=>p.look().status===status)
  assert.deepEqual([p.look().can.green,p.look().offers],[false,[]])
  await assert.rejects(p.go('green'),{code:'not_ready'})
  await assert.rejects(p.go('unconfirmed'),{code:'not_ready'})
 }
})
test('without the server new work starts only by choice, and work under way is paused and finished',async t=>{
 const {s,folder,kept,p}=await set(t)
 await sign_in(p)
 await p.b.present(TAG);await until(()=>p.look().status==='READY'&&p.look().waiting===0)
 s.down=true
 await p.b.present({kind:'typed',value:'14285'});await until(()=>p.look().status==='NOT CONFIRMED')
 assert.deepEqual([p.look().tone,p.look().can.green,p.look().offers],['unsure',false,['unconfirmed']])
 await assert.rejects(p.go('green'),{code:'not_confirmed'})
 await p.go('unconfirmed');await p.go('pause');await p.go('green');await p.go('green');await p.go('confirm')
 assert.deepEqual(p.station.waiting().map(e=>e.type),['job.presented','work.started','work.paused','work.resumed','work.finished'])
 await p.station.close()
 s.down=false
 await page(t,s,folder,kept)
 await until(()=>s.events.length===6)
})
test('READY goes when its time runs out, and the last answer is told with its time',async t=>{
 const {s,p}=await set(t)
 s.lasts=1
 await p.b.present(TAG);await until(()=>p.look().status==='READY')
 s.down=true
 await until(()=>p.look().status==='NOT CONFIRMED')
 assert.match(p.look().asked.words,/^Last answer at \d\d:\d\d: ready\. Cut the frame rails$/)
})
test('another job is not taken while work is under way',async t=>{
 const {s,p}=await set(t)
 await sign_in(p)
 await p.b.present(TAG);await until(()=>p.look().status==='READY');await p.go('green')
 await assert.rejects(p.b.present({kind:'typed',value:'14285'}),{code:'working'})
 await assert.rejects(p.go('spare',{kind:'typed',value:'14285'}),{code:'working'})
 await assert.rejects(p.go('sign_out'),{code:'working'})
 assert.equal(p.look().name,'Job 14284')
})
test('a hold that comes during work stands above it, stops nothing, and its release is said once',async t=>{
 let ahead=0
 const s=await server(t),folder=fs.mkdtempSync('/tmp/of-w-');t.after(()=>fs.rmSync(folder,{recursive:true,force:true}))
 s.answers['01020306']=['ready']
 const p=await page(t,s,folder,memory(),()=>Date.now()+ahead),see=()=>(({status,tone,message,phase,unsure})=>[status,tone,message,phase,unsure])(p.look())
 await sign_in(p)
 await p.b.present(TAG);await until(()=>p.look().status==='READY');await p.go('green')
 s.answers['01020306']=['held','Inspection hold']
 await p.b.present(TAG);await until(()=>p.look().status==='HOLD')
 assert.deepEqual(see(),['HOLD','held','Inspection hold. Pause the work and ask before you go on.','RUNNING',false])
 const before=p.look().times[0];ahead=5000
 assert(p.look().times[0]>=before+5000,'the clock stands still')
 assert.deepEqual(p.look().can,{problem:true,pause:true,green:true})
 // What was refused is said beside it, and does not take its place.
 await assert.rejects(p.b.present({kind:'typed',value:'14285'}),{code:'working'})
 assert.equal(see()[2],'Inspection hold. Pause the work and ask before you go on.');assert.match(p.look().note,/Finish the current work/)
 await p.go('pause');assert.deepEqual(see(),['HOLD','held','Inspection hold. The work is paused. Ask before you go on.','PAUSED',false])
 await p.go('green');await p.go('problem');assert.deepEqual([see()[0],see()[2]],['HOLD','Inspection hold. Say what is wrong, in your own words.'])
 await p.go('report','Blade blunt');assert.deepEqual([see()[0],see()[3]],['HOLD','PROBLEM'])
 await p.go('resolve');await p.go('green')
 s.answers['01020306']=['ready']
 await p.b.present(TAG);await until(()=>p.look().status==='RUNNING')
 assert.deepEqual(see(),['RUNNING','other','The hold was released. Work in progress. Pause, report a problem or finish.','RUNNING',false])
 ahead+=11000;assert.equal(p.look().message,'Work in progress. Pause, report a problem or finish.')
 await p.b.present(TAG);assert.equal(p.look().message,'Work in progress. Pause, report a problem or finish.')
 s.answers['01020306']=['held','Inspection hold.']
 await p.b.present(TAG);await until(()=>p.look().status==='HOLD')
 assert.equal(see()[2],'Inspection hold. Pause the work and ask before you go on.')
 await p.go('green');assert.deepEqual([see()[0],p.look().offers],['HOLD',['cancel','confirm']]);await p.go('confirm')
 assert.equal(p.look().status,'FINISHED')
 await until(()=>s.events.some(e=>e.type==='work.finished'))
 assert.deepEqual(s.events.at(-1).told,{answer:'held',confirmed:true})
})
test('a hold that could not be confirmed since is still a hold, also in a page that was closed',async t=>{
 const {s,folder,kept,p}=await set(t)
 await sign_in(p)
 await p.b.present(TAG);await until(()=>p.look().status==='READY');await p.go('green')
 s.lasts=1;s.answers['01020306']=['held','Inspection hold']
 await p.b.present(TAG);await until(()=>p.look().status==='HOLD'&&!p.look().unsure)
 s.down=true;await until(()=>p.look().unsure)
 const hold=['HOLD','held',true,'Inspection hold. Pause the work and ask before you go on.'],see=p=>(({status,tone,unsure,message})=>[status,tone,unsure,message])(p.look())
 assert.deepEqual(see(p),hold);assert.match(p.look().note,/^Not confirmed\. Inspection hold\. Last answer at \d\d:\d\d\.$/)
 await until(()=>kept.value.hold)
 await p.station.close()
 const again=await page(t,s,folder,kept)
 assert.deepEqual(see(again),hold)
 // A server that is there and cannot find out has not released it.
 s.down=false;s.lasts=30;s.answers['01020306']=['not_confirmed','Not known now.']
 await again.b.present(TAG);await until(()=>again.look().asked?.answer==='not_confirmed');assert.deepEqual(see(again),hold)
 s.answers['01020306']=['ready']
 await again.b.present(TAG);await until(()=>again.look().status==='RUNNING')
 assert.match(again.look().message,/^The hold was released\. /)
 await until(()=>!kept.value.hold)
})
test('a hold is a hold before work too, and only another confirmed answer ends it',()=>{
 const h=holds(),code=TAG,view=(answer,confirmed,words='x')=>({code,answer,confirmed,words,job:{label:'Job 14284',lines:[]},as_of:'2027-01-12T09:14:03.120Z'})
 assert.equal(h.see(code,view('ready',true)),null)
 assert.equal(h.see(code,view('held',true,'Inspection hold')).words,'Inspection hold')
 for(const later of [view('held',false,'Inspection hold'),view('not_confirmed',false),view('ready',false),null]){
  const held=h.see(code,later),row=shown(later||{code,answer:null},false,held)
  assert.deepEqual([row.status,row.tone,row.unsure,row.name,row.hold],['HOLD','held',true,'Job 14284','Inspection hold'])
 }
 assert.equal(h.see(code,view('elsewhere',true)),null)
 h.see(code,view('held',true));assert.equal(h.see({kind:'tag',value:'FF'},null),null)
})
test('a page closed in the middle of work goes on with it, with its ID and times',async t=>{
 const {s,folder,kept,p}=await set(t)
 await sign_in(p)
 await p.b.present(TAG);await until(()=>p.look().status==='READY')
 await p.go('green')
 const {work}=p.look(),since=kept.value.work.since
 await p.station.close()
 const again=await page(t,s,folder,kept,()=>since+65000)
 assert.deepEqual([again.look().work,again.look().phase,again.look().times,again.look().name],[work,'RUNNING',[65000,0,0],'Job 14284'])
 await again.go('green');await again.go('confirm')
 await until(()=>s.events.length===3)
 assert.deepEqual(s.events.slice(1).map(e=>[e.type,e.work]),[['work.started',work],['work.finished',work]])
})
test('a page closed between recording a step and hearing of it neither loses nor repeats the step',async t=>{
 for(const type of ['work.started','work.finished']){
  const {s,folder,kept,p}=await set(t)
  await sign_in(p)
  await p.b.present(TAG);await until(()=>p.look().status==='READY')
  await until(()=>p.look().waiting===0)
  s.down=true
  if(type==='work.finished'){await p.go('green');await p.go('green')}
  const put=kept.put
  kept.put=async v=>{if(!v.doing)throw Error('closed');return put(v)} // nothing after the intention is written
  await assert.rejects(p.go(type==='work.started'?'green':'confirm'))
  kept.put=put
  assert.equal(kept.value.doing.type,type)
  const id=p.station.waiting().at(-1).work
  await p.station.close()
  const again=await page(t,s,folder,kept)
  assert.equal(again.look().work,type==='work.started'?id:null)
  assert.equal(kept.value.doing,undefined)
 }
})
test('also when the server had it before the page closed',async t=>{
 const {s,folder,kept,p}=await set(t)
 await sign_in(p)
 await p.b.present(TAG);await until(()=>p.look().status==='READY')
 const put=kept.put
 kept.put=async v=>{if(!v.doing)throw Error('closed');return put(v)}
 await assert.rejects(p.go('green'))
 kept.put=put
 await until(()=>s.events.length===2&&p.look().waiting===0)
 await p.station.close()
 const again=await page(t,s,folder,kept)
 assert.deepEqual([again.look().phase,again.look().work],['RUNNING',s.events[1].work])
})
test('a step that was only intended did not happen',async t=>{
 const {s,folder,kept,p}=await set(t)
 await sign_in(p)
 await p.b.present(TAG);await until(()=>p.look().status==='READY')
 await p.go('green')
 await p.station.close()
 kept.value={...kept.value,doing:{type:'work.paused',next:{...kept.value.work,phase:'PAUSED'}},before:null}
 s.down=true
 const again=await page(t,s,folder,kept)
 assert.equal(again.look().phase,'RUNNING')
})
test('a spare tag goes on a job, and moves from unfinished work only by choice',async t=>{
 const {s,p}=await set(t)
 await assert.rejects(p.go('spare',{kind:'typed',value:'14284'}),{code:'person_needed'})
 await sign_in(p)
 await p.go('spare',{kind:'typed',value:'14284'})
 assert.equal(p.look().status,'PRESENT TAG')
 await assert.rejects(p.b.present({kind:'typed',value:'9'}),{code:'invalid'})
 s.in_use=true
 await assert.rejects(p.b.present({kind:'tag',value:'01020308'}),{code:'tag_in_use'})
 assert.deepEqual(p.look().offers,['keep_tag','replace'])
 await p.go('replace')
 assert.deepEqual(s.tags.map(x=>[x.tag,x.job.value,x.replace]),[['01020308','14284',false],['01020308','14284',true]])
 assert.deepEqual([p.look().status,p.look().message],['READY','Tag 01020308 is now on Job 14284.'])
 assert.equal(s.events.length,0) // putting a tag on a job is not a job presented
})
test('a revoked station starts nothing new, and still finishes',async t=>{
 const {s,p}=await set(t)
 await sign_in(p)
 await p.b.present(TAG);await until(()=>p.look().status==='READY');await p.go('green')
 s.state='revoked'
 await p.station.me()
 await p.go('green');await p.go('confirm')
 assert.equal(p.look().status,'REVOKED')
 assert(p.look().waiting>0)
 await assert.rejects(p.b.present(TAG),{code:'station_revoked'})
})
test('what is next comes from the server',async t=>{
 const {p}=await set(t)
 await until(()=>p.look().queue)
 assert.deepEqual([p.look().queue.confirmed,p.look().queue.jobs[0].label],[true,'Job 14285'])
})
test('a scanner is told from a person by its speed, and a tag by its prefix',()=>{
 assert.deepEqual(code_of('14284',60),{kind:'barcode',value:'14284'})
 assert.deepEqual(code_of(' 14284 ',1200),{kind:'typed',value:'14284'})
 assert.deepEqual(code_of('tag:01 02:03-0a'),{kind:'tag',value:'0102030A'})
 assert.equal(code_of('  '),null)
})
test('long text is cut with care',()=>{
 assert.equal(cut('Cut the frame rails',40),'Cut the frame rails')
 assert.equal(cut('Cut the frame rails',16),'Cut the frame…')
 assert.equal(cut('Cut the frame rails',14),'Cut the frame…')
 assert.equal(cut('Last answer at 21:24: ready. Cut the frame rails',29),'Last answer at 21:24: ready…') // the room ends at a space
 assert.equal(cut('x'.repeat(200),10),'x'.repeat(9)+'…')
 assert.equal(cut('👩‍🔧👩‍🔧👩‍🔧',8),'👩‍🔧👩‍🔧…')
 assert.equal(cut('long',0),'')
})
test('an answer that is not confirmed never has the word or the tone of READY',()=>{
 const view={code:TAG,answer:'ready',confirmed:false,words:'8 kits',job:null,as_of:'2027-01-12T09:14:03.120Z'}
 assert.deepEqual([shown(view).status,shown(view).tone],['NOT CONFIRMED','unsure'])
 assert.equal(shown({...view,confirmed:true}).tone,'ready')
 assert.equal(shown({...view,answer:'not_confirmed',words:'Not known now.'}).words,'Not known now.')
})
test('the code to scan',()=>{
 const g=qr('https://factory.example/sign-in/in-310')
 // This one was read back with macOS's own reader, as were codes of every length up to 213 bytes.
 assert.equal(createHash('sha256').update(g.map(r=>r.map(Number).join('')).join('\n')).digest('hex').slice(0,16),'440b76fbf0275c1d')
 assert.equal(qr('x'.repeat(214)),null)
})

for(const reason of ['Inspection hold','Cancelled'])test(reason+' blocks new work during an outage and after reopening',async t=>{
 const {s,p,folder,kept}=await set(t,{'01020306':['held',reason]})
 await sign_in(p)
 s.lasts=1
 await p.b.present(TAG)
 await until(()=>p.look().status==='HOLD'&&kept.value?.hold?.words===reason)
 s.down=true
 await until(()=>p.look().unsure)
 const check=async desk=>{
  assert.equal(desk.look().status,'HOLD')
  assert.equal(desk.look().can.green,false)
  assert.deepEqual(desk.look().offers,[])
  for(const action of ['green','unconfirmed'])await assert.rejects(desk.go(action),{code:'not_ready'})
  assert(!desk.station.waiting().some(e=>e.type==='work.started'))
 }
 await check(p)
 await p.b.present({kind:'typed',value:'14285'})
 await until(()=>p.look().offers.includes('unconfirmed'))
 await p.station.close()
 const again=await page(t,s,folder,kept)
 await again.b.present(TAG)
 await check(again)
 assert(!kinds(s).includes('work.started'))
 s.down=false;s.lasts=30;s.answers[TAG.value]=['ready']
 await again.b.present(TAG)
 await until(()=>again.look().can.green)
 await again.go('green')
 await until(()=>kinds(s).includes('work.started'))
 assert.equal(kinds(s).filter(k=>k==='work.started').length,1)
})
test('a job with no answer yet is said to be not confirmed, never left without a word',()=>{
 const none={code:{kind:'tag',value:TAG},answer:null}
 const held={name:'Job',words:'Inspection hold',as_of:'2026-12-28T09:00:00.000Z'}
 for(const s of [shown(none),shown(none,true),shown(none,false,held)])assert.equal(s.confirmed,false)
})
