'use strict'
/* The files that more than one repository has are the same bytes in each. A repository that is not here is left out.
   OPENFACT_REPOS is the folder with the three station repositories, OPENFACT_CORE the folder of openfact-core. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const repos=process.env.OPENFACT_REPOS||path.join(__dirname,'../..'),core=process.env.OPENFACT_CORE||path.join(repos,'openfact-core')
const mine=file=>path.join(__dirname,file),there=(repo,file)=>path.join(repos,'openfact-'+repo,file)
for(const [file,...others] of [
 ['app/client.cjs',path.join(core,'station/client.cjs'),there('clipboard-dock','bench/client.cjs'),there('box-station','bench/client.cjs')],
 ['app/terminal.cjs',path.join(core,'workstation.cjs')],
 ['app/connect.cjs',there('clipboard-dock','bench/connect.cjs'),there('box-station','bench/connect.cjs')],
 ['browser.cjs',there('clipboard-dock','browser.cjs'),there('box-station','browser.cjs')],
 ['connection-tests.cjs',there('clipboard-dock','connection-tests.cjs'),there('box-station','connection-tests.cjs')]
])for(const other of others){
 const here=fs.existsSync(other)
 if(here)assert(fs.readFileSync(mine(file)).equals(fs.readFileSync(other)),file+' is not the same as '+other)
 console.log((here?'same      ':'not here  ')+file+' and '+other)
}
