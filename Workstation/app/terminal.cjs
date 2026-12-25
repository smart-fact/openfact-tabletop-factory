'use strict'
const stations=['CUT-01','ASM-02','PACK-01']
const names=['Cutting','Assembly','Packing']
const jobs=[
 {id:'14283',tag:'01020305',hold:true,kits:12,cut:[6,4,2]},
 {id:'14284',tag:'01020306',kits:8,cut:[4,3,1],box:'014',tare:640},
 {id:'14285',tag:'01020307',kits:6,cut:[3,2,1],box:'015',tare:590}
]
for(const j of jobs)j.target=j.kits*2
function identify(input){
 const code=input.trim().toUpperCase()
 if(/^TAG:[A-F0-9 :\-]+$/.test(code))return jobs.findIndex(j=>j.tag===code.slice(4).replace(/[ :\-]/g,''))
 return jobs.findIndex(j=>[j.id,'JOB-'+j.id,'JOB '+j.id].includes(code))
}
function create(connected=false,clock=Date.now){
 let selected,station,operator,phase,progress,start,totals,pending,tote,counts,offset,arrival,notice
 const events=[]
 function reset(){
  selected=-1;station=0;operator='OP-01';phase='IDLE';progress=[0,0,0];start=0;totals=[0,0,0]
  pending=false;tote=1;counts=[0,14,10];offset=0;arrival=null;notice='';events.length=0
 }
 reset()
 function times(now){
  const t=totals.slice(),i=['RUNNING','PAUSED','PROBLEM'].indexOf(phase)
  if(i>=0)t[i]+=Math.max(0,now-start)
  return t
 }
 function read(now=clock()){
  const job=jobs[selected],box=jobs[tote],n=counts[tote],net=80*n+offset,qty=offset?null:n
  const step=progress[selected]||0,locked=['RUNNING','PAUSED','PROBLEM'].includes(phase)
  const status=phase==='COMPLETE'&&step===3&&connected?
   (selected!==tote?'WRONG TOTE':offset?'CHECK WEIGHT':n===job.target?'REVIEW':n<job.target?'SHORT':'OVER'):phase
  const hint={IDLE:'Scan a job or present a sample tag.',READY:'Press Start to begin '+names[station]+'.',
   HOLD:'Inspection hold. Choose a different job.',BLOCKED:'Expected '+names[step]+'. Change station and scan again.',
   RUNNING:'Work in progress. Pause, report a problem or request finish.',PAUSED:'Press Resume when work restarts.',
   PROBLEM:'Resolve the issue before resuming.',COMPLETE:step===3?'All operations reported. Inspect the kit.':'Select '+stations[step]+' and scan this job again.',
   SHORT:'Add '+(job?.target-n)+' brackets for this job.',OVER:'Remove the extra parts and check the kit.',
   REVIEW:'Reported operations and weight agree. Inspect before release.', 'CHECK WEIGHT':'Inspect the unexpected load.',
   'WRONG TOTE':'Use tote '+job?.box+' for this job.'}
  return {selected,station,operator,phase,locked,pending,step,status,job,box,tote,n,net,qty,offset,
   times:times(now),arrival,message:notice||(pending?'Confirm that the operation is finished.':hint[status])}
 }
 function act(action,value,source='screen'){
  const now=clock(),before=read(now)
  notice=''
  let type=action,detail='',extra={}
  function reject(message){notice=message;type='rejected';detail=message}
  function change(next){totals=times(now);start=now;phase=next;pending=false}
  if(action==='scan'){
   const index=identify(value)
   if(before.locked)reject('Finish the current operation before changing jobs.')
   else{
    selected=index;totals=[0,0,0];arrival=null;pending=false
    if(index<0){phase='IDLE';reject('Unknown job. Scan a recognised identifier.')}
    else{
     const job=jobs[index],step=progress[index]
     phase=job.hold?'HOLD':step===3?'COMPLETE':step!==station?'BLOCKED':'READY'
     if(phase==='READY')arrival=now
     type='identified';detail='Job '+job.id+' · '+phase
    }
   }
  }else if(action==='station'||action==='operator'){
   if(before.locked)reject('Station and operator are locked during an operation.')
   else if(action==='station'&&stations.includes(value)){
    station=stations.indexOf(value);selected=-1;phase='IDLE';arrival=null;totals=[0,0,0];detail=value
   }else if(action==='operator'&&['OP-01','OP-02'].includes(value)){operator=value;detail=value}
   else reject('Invalid setup')
  }else if(connected&&['tote','part','load'].includes(action)){
   if(action==='tote'&&[1,2].includes(value)){tote=value;offset=0}
   else if(action==='part'&&[-1,1].includes(value))counts[tote]=Math.max(0,Math.min(24,counts[tote]+value))
   else if(action==='load'&&[0,24].includes(value))offset=value
   else throw Error('Invalid scale action')
   const {box,net,qty}=read(now)
   extra={box:box.box,box_job:box.id,net_g:net,gross_g:net+box.tare,parts:qty}
   type='scale';detail='Tote '+box.box+' · '+net+' g'
  }else if(action==='problem'&&before.locked&&phase!=='PROBLEM'){
   change('PROBLEM');detail='Problem reported'
  }else if(action==='pause'&&phase==='RUNNING'){
   change('PAUSED');detail='Paused'
  }else if(action==='green'&&phase==='READY'){
   change('RUNNING');type='started';extra.wait_ms=Math.max(0,now-arrival);detail='Started'
  }else if(action==='green'&&phase==='PAUSED'){
   change('RUNNING');type='resumed';detail='Resumed'
  }else if(action==='resolve'&&phase==='PROBLEM'){
   change('PAUSED');detail='Issue resolved · paused'
  }else if(action==='green'&&phase==='RUNNING'&&!pending){
   pending=true;type='requested';detail='Finish requested'
  }else if(action==='cancel'&&pending){
   pending=false;detail='Finish cancelled'
  }else if(action==='confirm'&&pending&&phase==='RUNNING'&&source==='screen'){
   change('COMPLETE');progress[selected]++;type='completed';detail='Completion confirmed'
  }else reject(pending?'Confirm on screen or cancel.':before.message)
  const s=read(now)
  events.push({seq:events.length+1,utc:new Date(now).toISOString(),type,source,operator,station:stations[station],
   job:s.job?.id||null,stage:s.step,status:s.status,phase,detail,work_ms:s.times[0],pause_ms:s.times[1],problem_ms:s.times[2],...extra})
  return s
 }
 return {events,read,act,reset}
}
module.exports={create,jobs,stations,names,identify}
