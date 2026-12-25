const {create,identify}=require('./app/terminal.cjs')
const assert=require('node:assert/strict')
let now=0
const f=create(true,()=>now),go=f.act
assert.equal(identify('TAG:01:02:03:06'),1)
assert.equal(go('scan','14283').phase,'HOLD')
assert.equal(go('green').phase,'HOLD')
go('station','PACK-01')
assert.equal(go('scan','14284').phase,'BLOCKED')
go('station','CUT-01')
go('scan','14284')
assert.equal(go('scan','unknown').phase,'IDLE')
go('scan','JOB-14284')
now=1000
go('green')
assert.equal(f.events.at(-1).wait_ms,1000)
assert.equal(go('scan','14285').job.id,'14284')
assert.equal(go('operator','OP-02').operator,'OP-01')
assert.equal(go('station','ASM-02').station,0)
now=4000
go('pause')
now=5000
go('problem')
now=9000
assert.equal(go('green').phase,'PROBLEM')
go('resolve')
now=10000
go('green')
now=11000
go('green')
assert.equal(go('confirm',null,'Pico').step,0)
go('cancel')
assert.equal(go('confirm').step,0)
go('green')
assert.deepEqual(go('confirm').times,[4000,2000,4000])
assert.equal(go('confirm').step,1)
for(const station of ['ASM-02','PACK-01']){
 go('station',station);go('scan','14284');go('green');go('green');go('confirm')
}
assert.equal(f.read().status,'SHORT')
go('part',1)
assert.equal(go('part',1).status,'REVIEW')
assert.equal(go('load',24).status,'CHECK WEIGHT')
assert.equal(go('tote',2).status,'WRONG TOTE')
assert.equal(f.events.filter(e=>e.type==='completed').length,3)
assert(!JSON.stringify(f.events).includes('01020306'))
console.log('Workstation checks passed')
