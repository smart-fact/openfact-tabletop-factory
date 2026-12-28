'use strict'
/* Opens a page of this repository in Chrome without a window, for the tests and the test driver. Nothing to install:
   CHROME is the program file of Chrome, Chromium or Edge. The same file is in the three station repositories. */
const {spawn}=require('node:child_process')
const fs=require('node:fs'),http=require('node:http'),readline=require('node:readline')

function browser(profile){
 if(!process.env.CHROME)throw Error('Set CHROME to the program file of Chrome, Chromium or Edge.')
 const chrome=spawn(process.env.CHROME,['--headless','--remote-debugging-pipe','--no-first-run','--enable-unsafe-swiftshader','--user-data-dir='+profile],{stdio:['ignore','ignore','ignore','pipe','pipe']})
 const waiting=new Map(),heard=new Map()
 let last=0,rest=''
 chrome.stdio[4].setEncoding('utf8').on('data',part=>{
  const messages=(rest+part).split('\0');rest=messages.pop()
  for(const {id,result,error,method,params,sessionId} of messages.map(m=>JSON.parse(m))){
   if(id)waiting.get(id)(error?Promise.reject(Error(error.message)):result)
   else heard.get(sessionId)?.(method,params)
  }
 })
 const send=(method,params={},sessionId)=>new Promise(done=>{waiting.set(++last,done);chrome.stdio[3].write(JSON.stringify({id:last,method,params,sessionId})+'\0')})
 return {
  /* Opens url. errors holds what the page wrote to its console as an error, and what it threw. */
  async tab(url,{width=1280,height=900,scale=1}={}){
   const {targetId}=await send('Target.createTarget',{url:'about:blank'}),{sessionId}=await send('Target.attachToTarget',{targetId,flatten:true})
   const errors=[]
   let loaded
   heard.set(sessionId,(method,p)=>{
    if(method==='Page.loadEventFired')loaded()
    if(method==='Runtime.exceptionThrown')errors.push(p.exceptionDetails.exception?.description||p.exceptionDetails.text)
    if(method==='Runtime.consoleAPICalled'&&p.type==='error')errors.push(p.args.map(a=>a.value||a.description).join(' '))
    // Chrome notes each call that a server refused. A test refuses some on purpose.
    if(method==='Log.entryAdded'&&p.entry.level==='error'&&!p.entry.url?.includes('/api/stations/v1/'))errors.push(p.entry.text+' '+(p.entry.url||''))
   })
   for(const what of ['Page','Runtime','Log'])await send(what+'.enable',{},sessionId)
   const size=(width,height,scale=1)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:scale,mobile:false},sessionId)
   await size(width,height,scale)
   await send('Emulation.setScrollbarsHidden',{hidden:true},sessionId)
   const load=async start=>{const ready=new Promise(done=>{loaded=done});await start();await ready}
   await load(()=>send('Page.navigate',{url},sessionId))
   const run=async expression=>{
    const {result,exceptionDetails}=await send('Runtime.evaluate',{expression:'(async()=>('+expression+'))()',awaitPromise:true,returnByValue:true},sessionId)
    if(exceptionDetails)throw Error(exceptionDetails.exception?.description||exceptionDetails.text)
    return result.value
   }
   return {errors,size,run,
    /* Comes back with the new page. Chrome may say that a page is loaded while it is still the old one. */
    async reload(){
     await run('window.before=true')
     await load(()=>send('Page.reload',{},sessionId))
     while(await run('Boolean(window.before)').catch(()=>true))await new Promise(done=>setTimeout(done,20)) // between two pages it cannot be asked
    },
    async picture(file,whole=true){
     const {cssContentSize:{width,height}}=await send('Page.getLayoutMetrics',{},sessionId)
     const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:whole,...(whole&&{clip:{x:0,y:0,width,height,scale:1}})},sessionId)
     fs.writeFileSync(file,Buffer.from(data,'base64'))
    },
    close:()=>send('Target.closeTarget',{targetId})
   }
  },
  close:()=>new Promise(done=>{chrome.once('exit',done);chrome.kill()})
 }
}
/* Serves one file on this computer. The same port is the same origin, and so the same store. */
async function site(file,port=0){
 const web=http.createServer((req,res)=>req.url==='/'?res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(fs.readFileSync(file)):res.writeHead(204).end())
 await new Promise((done,fail)=>web.once('error',fail).listen(port,'127.0.0.1',done))
 return {url:'http://127.0.0.1:'+web.address().port+'/',close:()=>{web.closeAllConnections();web.close()}}
}
/* Calls a function of the page's openfact object. A refusal comes back as {error: code}. */
const call=(tab,name,...given)=>tab.run(`(async()=>openfact.${name}(${given.map(v=>JSON.stringify(v)).join()}))().then(v=>v===undefined?null:v,e=>({error:e.code||e.message}))`)
/* For the connection tests of openfact-core: answers each line of JSON with a line of JSON.
   What is not in can is what this kind of station has no way to do. */
async function obey(can){
 for await(const line of readline.createInterface({input:process.stdin})){
  const asked=JSON.parse(line)
  let answer
  try{answer=can[asked.do]?await can[asked.do](asked)||{}:{cannot:'this station cannot '+asked.do}}catch(e){answer={error:e.code||String(e)}}
  console.log(JSON.stringify(answer))
 }
}
module.exports={browser,site,call,obey}
