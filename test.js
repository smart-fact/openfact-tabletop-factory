const assert=require('node:assert/strict');
const {move,parseTag,stations}=require('./flow');
const events=[];
assert.equal(move(events,'JOB-101','Packing'),'Scan at Cutting first');
assert.equal(events.length,0);
for(const station of stations){
  assert.equal(move(events,'JOB-101',station),null);
  assert.match(move(events,'JOB-101',station),/Already recorded/);
  if(station==='Assembly')assert.equal(move(events,'JOB-102','Cutting'),null);
}
assert.equal(move(events,'JOB-101','Cutting'),'Route complete');
assert.equal(events.length,4);
assert.equal(move(events,'JOB-102','Assembly'),null);
assert.throws(()=>move(events,'JOB-101','Dispatch'));
assert.equal(parseTag('TAG:04 0a 3b 45 6a 01 11\r'),'040A3B456A0111');
assert.equal(parseTag('TAG:AB:CD:00:02'),'ABCD0002');
for(const line of ['TAG:1','TAG:123456789','TAG:1234567Z','boot','ERROR:Wire'])assert.equal(parseTag(line),null);
console.log('Route and serial parser tests passed');
