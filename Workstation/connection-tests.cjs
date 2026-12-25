'use strict'
/* Runs the connection tests of openfact-core on a station, and leaves out by name what the station cannot do:

     node connection-tests.cjs <openfact-core>/station/check.cjs "<command of the driver>" ["<case left out>" ...]

   A case left out counts only when it stopped because the station itself said that it cannot. One that the station
   can do after all, or that failed for another reason, fails here. The same file is in the three station repositories. */
const {spawn}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),readline=require('node:readline')
const LAST='every signature right, and every message in the format'
async function main(check,driver,...left_out){
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'of-'))
 const run=spawn(process.execPath,[check,'--driver',driver],{stdio:['ignore','pipe','pipe'],env:{...process.env,TMPDIR:folder}}),seen=new Set()
 let passed=0,failed=0
 // A browser that is still closing keeps check.cjs from removing its folder at the end. That is done here.
 run.stderr.on('data',text=>{if(!seen.has(LAST))process.stderr.write(text)})
 for await(const line of readline.createInterface({input:run.stdout})){
  const [,result,name,why='']=line.match(/^(passed|failed|not tried) +(.*?)(?:: (.*))?$/)||[]
  if(!result){if(!/^\d+ passed/.test(line))console.log(line);continue}
  seen.add(name)
  if(left_out.includes(name)&&result==='failed'&&/the station (refused|could not) .*: this station (cannot|has no)/.test(line))console.log('left out  '+name+': '+why.replace(/^.*?: /,''))
  else if(result==='passed'&&!left_out.includes(name)){passed++;console.log(line)}
  else{failed++;console.log(result==='passed'?'failed    '+name+': it was to be left out, and the station can do it':line)}
 }
 fs.rmSync(folder,{recursive:true,force:true,maxRetries:20,retryDelay:100})
 for(const name of [LAST,...left_out])if(!seen.has(name)){failed++;console.log('failed    the tests did not come to the case '+name)}
 console.log(`${passed} passed, ${failed} failed, ${left_out.length} left out`)
 return passed&&!failed?0:1
}
main(...process.argv.slice(2)).then(code=>process.exit(code))
