'use strict'
/* Tests of the built page in a real browser: CHROME=/path/to/chrome node Workstation/test-page.cjs
   The server is the one of the connection tests in openfact-core: OPENFACT_CORE, or openfact-core beside this repository.
   PICTURES names a folder to keep pictures in. */
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {browser,site,call}=require('./browser.cjs')
const repos=process.env.OPENFACT_REPOS||path.join(__dirname,'../..')
const {serve}=require(path.join(process.env.OPENFACT_CORE||path.join(repos,'openfact-core'),'station/check.cjs'))
const PAGE=path.join(__dirname,'app/dist/index.html'),TAG={kind:'tag',value:'01020306'}
const wait=ms=>new Promise(done=>setTimeout(done,ms))

async function set(t,options){
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'of-page-')),s=await serve(0).listening,web=await site(PAGE),chrome=browser(profile)
 t.after(async()=>{await chrome.close();web.close();s.close();fs.rmSync(profile,{recursive:true,force:true,maxRetries:20,retryDelay:100})})
 const tab=await chrome.tab(web.url,options),go=(name,...given)=>call(tab,name,...given)
 await until(()=>tab.run(`!document.querySelector('#pico').textContent`),'the model is not drawn')
 const picture=async(name,size)=>{
  if(!process.env.PICTURES)return
  if(size)await tab.size(...size)
  await wait(300);await tab.picture(path.join(process.env.PICTURES,name+'.png'))
  if(size)await tab.size(1280,900)
 }
 const text=()=>tab.run('document.body.innerText'),shows=(what,words)=>until(async()=>(await go('look'))[what]===words,what+' is not '+words)
 const join=async()=>{assert.equal((await go('connect',{server:s.url,code:s.code})).state,'waiting');s.state='active';await shows('state','active')}
 const sign_in=async()=>{const {url}=await go('sign_in');await fetch(url);await shows('person','OP-01')}
 return {s,web,chrome,tab,go,picture,text,shows,join,sign_in}
}
async function until(test,words){for(let i=0;i<300;i++){if(await test())return;await wait(50)}assert.fail(words)}
const SAMPLES=/14283 · Hold|14285|OP-02|Sample|sample|Cutting →|demo|simulat/i

test('with no server the page is as it was, and one line under its footer offers a server',{timeout:60000},async t=>{
 const {tab,go,text,picture}=await set(t)
 assert.equal((await go('look')).state,null)
 assert.match(await text(),/Local trial · Sample jobs/i)
 await tab.run(`document.querySelectorAll('#tags button')[1].click()`)
 assert.match(await text(),/READY\s+Press Start to begin Cutting\.\s+Job 14284 · 8 kits/)
 await tab.run(`document.querySelector('#green').click()`)
 assert.match(await text(),/RUNNING/)
 await tab.run(`document.querySelector('footer+button').click()`)
 await picture('workstation-connect')
 await tab.run(`(document.querySelector('dialog input[name=server]').value='http://factory.example',document.querySelector('dialog .of-main').click())`)
 await until(()=>tab.run(`document.querySelector('dialog .of-trouble').textContent.includes('must start with https')`),'the wrong address is not explained')
 assert.equal(await tab.run(`localStorage.getItem('openfact-workstation')`),null)
 assert.deepEqual(tab.errors,[])
})
test('a connected bench, from the code to the last event, in what a person sees',{timeout:120000},async t=>{
 const {s,tab,go,text,picture,shows,join,sign_in}=await set(t)
 await join()
 assert.doesNotMatch(await text(),SAMPLES)
 await go('present',TAG);await shows('status','READY')
 await until(async()=>/Next at this bench/i.test(await text()),'what is next is not shown')
 await picture('workstation-ready')
 await go('sign_in');await picture('workstation-sign-in');await picture('workstation-sign-in-phone',[390,844,2])
 assert.match(await text(),/47/)
 await sign_in()
 await go('press','green');await shows('status','RUNNING')
 s.answer='held'
 await until(async()=>(await go('look')).note.includes('HOLD'),'a hold set during the work is not shown')
 await picture('workstation-hold-during-work')
 await tab.run(`document.querySelectorAll('#steps button')[0].click()`);await shows('status','PROBLEM?')
 await tab.run(`(document.querySelector('#words').value='Saw blade blunt',document.querySelector('#problem button').click())`);await shows('status','PROBLEM')
 await tab.run(`document.querySelector('#resolve').click()`);await shows('status','PAUSED')
 await tab.run(`document.querySelector('#green').click()`);await shows('status','RUNNING')
 await tab.run(`document.querySelector('#green').click()`);await shows('status','CONFIRM');await picture('workstation-finish')
 await tab.run(`document.querySelector('#confirm').click()`);await shows('status','FINISHED')
 await until(()=>s.events.size===6,'the events did not come')
 assert.deepEqual([...s.events.values()].map(e=>e.event.type),['job.presented','work.started','work.problem','work.paused','work.resumed','work.finished'])
 assert.equal([...s.events.values()].find(e=>e.event.type==='work.problem').event.data.words,'Saw blade blunt')
 s.answer='held';await go('present',TAG);await shows('status','HOLD');await picture('workstation-hold');await picture('workstation-hold-phone',[390,844,2])
 assert.deepEqual([s.wrong,tab.errors],[[],[]])
})
test('the cable pulled out: nothing is ready, work goes on, and a reload loses nothing',{timeout:120000},async t=>{
 const {s,tab,go,text,picture,shows,join,sign_in}=await set(t)
 await join();await sign_in()
 await go('present',TAG);await shows('status','READY');await go('press','green')
 const {work}=await go('look')
 s.close() // the server itself is gone
 await go('press','pause')
 const before=await go('look')
 await tab.reload()
 await shows('phase','PAUSED')
 assert.equal((await go('look')).work,work)
 assert(!/READY/.test(await text()),'READY is shown after a reload without a server')
 await go('press','green');await go('press','green');await go('choose','confirm');await shows('status','FINISHED')
 assert((await go('look')).times[0]>=before.times[0])
 await go('present',{kind:'typed',value:'14284'});await shows('status','NOT CONFIRMED')
 await picture('workstation-not-confirmed');await picture('workstation-not-confirmed-phone',[390,844,2])
 assert.equal((await go('press','green')).error,'not_confirmed')
 await go('choose','unconfirmed');await shows('phase','RUNNING')
 const waiting=await go('waiting')
 assert.deepEqual(waiting.at(-1).told,null)
 assert.equal((await go('disconnect')).error,'Finish the work before you disconnect.')
 assert.equal(new Set(waiting.map(e=>e.number)).size,waiting.length)
})
test('network(false) is the same as a pulled cable, and network(true) puts it back',{timeout:60000},async t=>{
 const {s,go,shows,join}=await set(t)
 await join()
 await go('network',false)
 await go('present',TAG);await shows('status','NOT CONFIRMED')
 assert.equal((await go('look')).waiting,1)
 await go('network',true);await shows('status','READY');await shows('waiting',0)
 assert.equal(s.events.size,1)
})
test('a refused event is seen in the window and cleared, and disconnecting brings the page on its own back',{timeout:60000},async t=>{
 const {s,tab,go,text,picture,shows,join}=await set(t)
 await join()
 s.batch=()=>({refuse:0});await go('present',TAG);await shows('refused',1)
 await tab.run(`document.querySelector('.of-link').click()`)
 await until(async()=>/The test refuses this event/.test(await text()),'the reason is not shown')
 await picture('workstation-refused')
 await tab.run(`[...document.querySelectorAll('dialog li button')][0].click()`);await shows('refused',0)
 await tab.run(`document.querySelector('[data-do=leave]').click()`)
 await until(async()=>/Local trial · Sample jobs/i.test(await text()),'the page on its own did not come back')
 // Going back needs no new code: the page still has its key.
 assert.equal((await go('connect',{server:s.url})).state,'active')
 assert.deepEqual(tab.errors,[])
})
test('a second tab does not take the station',{timeout:60000},async t=>{
 const {web,chrome,tab,go,join,shows}=await set(t)
 await join()
 const other=await chrome.tab(web.url)
 await until(async()=>/another tab/.test((await call(other,'look')).trouble||''),'the second tab does not say why')
 assert.doesNotMatch(await other.run('document.body.innerText'),SAMPLES)
 await tab.close()
 await until(async()=>(await call(other,'look')).state==='active','the second tab does not take over when the first closes')
})
test('long labels and 200 characters stay off the status, on a phone too',{timeout:60000},async t=>{
 const {s,tab,go,picture,shows,join}=await set(t)
 await join()
 await tab.run(`(window.kept=window.fetch,window.fetch=async(...a)=>{const r=await kept(...a);if(!String(a[0]).endsWith('/status'))return r
  const b=await r.json();b.job={label:'Job 14284 for the long workbench in the far corner of the second hall',lines:Array(8).fill('4 × 650 mm rail, planed on both sides and drilled for the pivot')}
  b.words=('Cut the frame rails and check each against the drawing before the next one is cut. '.repeat(3)).slice(0,200);return new Response(JSON.stringify(b),r)},1)`)
 await go('present',TAG);await shows('status','READY');await picture('workstation-long')
 await tab.size(390,844,2);await wait(300)
 assert.equal(await tab.run('document.documentElement.scrollWidth<=innerWidth'),true)
 await picture('workstation-long-phone',[390,844,2])
 assert.deepEqual(tab.errors,[])
})
