'use strict';
const stations = ['Cutting','Assembly','Packing'];
function move(events,job,station,at = new Date().toISOString()){
  if(!/^JOB-[0-9]{3,}$/.test(job) || !stations.includes(station)) throw Error('Invalid job or station');
  const last=events.find(e=>e.job===job);
  const step=last ? stations.indexOf(last.station)+1 : 0;
  if(last?.station===station) return 'Already recorded at '+station;
  if(step===3) return 'Route complete';
  if(stations[step]!==station) return 'Scan at '+stations[step]+' first';
  events.unshift({job,station,at});
  return null;
}
function parseTag(line){
  const match=line.trim().match(/^TAG:([a-fA-F0-9 :\-]+)$/);
  if(!match) return null;
  const uid=match[1].replace(/[ :\-]/g,'').toUpperCase();
  return [8,14,20].includes(uid.length) ? uid : null;
}
if(typeof module!=='undefined') module.exports={move,parseTag,stations};
