'use strict'
/* The workstation page as the station in the connection tests of openfact-core. check.cjs starts this with the
   server's address and an empty folder; README.md has the whole command. Everything goes through openfact, the
   page's own functions, so the page does it as it does for a person. */
const path=require('node:path')
const {browser,site,call,obey}=require('./browser.cjs')

async function main(server,folder){
 const web=await site(path.join(__dirname,'app/dist/index.html'),47835)
 const tab=await browser(path.join(folder,'profile')).tab(web.url)
 const look=()=>call(tab,'look')
 for(let i=0;i<100&&(await look()).status==='NOT OPEN';i++)await new Promise(done=>setTimeout(done,50))
 /* Presses in turn, and stops at the first that the page refuses. */
 const press=async(...steps)=>{let answer;for(const step of steps)if((answer=await call(tab,...step)).error)break;return answer.error?answer:{}}
 const work={'work.started':()=>press(['press','green']),'work.paused':()=>press(['press','pause']),'work.resumed':()=>press(['press','green']),
  'work.problem':words=>press(['press','problem'],['report',words]),
  'work.finished':async()=>press(...((await look()).phase==='PROBLEM'?[['choose','resolve'],['press','green']]:[]),['press','green'],['choose','confirm'])}
 await obey({
  enrol:({code})=>call(tab,'connect',{server,code}),
  present:({code,bay})=>bay===null?call(tab,'present',code):{cannot:'this station has no bays'},
  work:({type,words})=>work[type](words),
  tag:({tag,job,replace})=>call(tab,'tag',tag,job,replace),
  sign_in:()=>call(tab,'sign_in'),sign_out:()=>call(tab,'sign_out'),look
 })
}
main(...process.argv.slice(2))
