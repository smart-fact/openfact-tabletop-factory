'use strict'
/* A QR code of a short text, such as the address where a person signs in. qr(text) gives rows of true and
   false, or null when the text is longer than 213 bytes. Byte mode, error correction M, versions 1 to 10. */
const PARTS=[[26,10,1],[44,16,1],[70,26,1],[100,18,2],[134,24,2],[172,16,4],[196,18,4],[242,22,4],[292,22,5],[346,26,5]] // bytes, correction bytes in a block, blocks
const CENTRES=[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]]
const MASKS=[(x,y)=>(x+y)%2,(x,y)=>y%2,(x,y)=>x%3,(x,y)=>(x+y)%3,(x,y)=>((y>>1)+Math.floor(x/3))%2,(x,y)=>x*y%2+x*y%3,(x,y)=>(x*y%2+x*y%3)%2,(x,y)=>((x+y)%2+x*y%3)%2]

function times(a,b){let r=0;for(;b;b>>=1,a=a<<1^(a>127?285:0))if(b&1)r^=a;return r} // in the field of 256 elements
function correction(data,n){
 let made=[1],root=1
 for(let i=0;i<n;i++,root=times(root,2))made=[...made,0].map((v,j)=>v^(j?times(made[j-1],root):0))
 const rest=[...data,...Array(n).fill(0)]
 for(let i=0;i<data.length;i++){const lead=rest[i];if(lead)made.forEach((v,j)=>rest[i+j]^=times(v,lead))}
 return rest.slice(-n)
}
function remainder(value,by,bits){let r=value<<bits;for(let i=31;i>=bits;i--)if(r>>>i&1)r^=by<<(i-bits);return value<<bits|r}

function qr(text){
 const bytes=new TextEncoder().encode(text),room=([total,fix,blocks])=>total-fix*blocks
 const v=PARTS.findIndex((p,i)=>bytes.length+(i<9?2:3)<=room(p))+1
 if(!v)return null
 const [,fix,blocks]=PARTS[v-1],holds=room(PARTS[v-1]),bits=[],put=(value,n)=>{while(n--)bits.push(value>>n&1)}
 put(4,4);put(bytes.length,v<10?8:16);bytes.forEach(b=>put(b,8))
 put(0,Math.min(4,holds*8-bits.length));put(0,-bits.length&7)
 for(let i=0;bits.length<holds*8;i++)put(i%2?17:236,8)
 const words=Array.from({length:holds},(_,i)=>parseInt(bits.slice(i*8,i*8+8).join(''),2))
 const short=Math.floor(holds/blocks),long=holds%blocks,data=[]
 for(let i=0,at=0;i<blocks;i++){const n=short+(i>=blocks-long);data.push(words.slice(at,at+=n))}
 const extra=data.map(d=>correction(d,fix)),woven=[]
 for(let i=0;i<=short;i++)for(const d of data)if(i<d.length)woven.push(d[i])
 for(let i=0;i<fix;i++)for(const e of extra)woven.push(e[i])

 const size=17+4*v,grid=Array.from({length:size},()=>Array(size).fill(null)),set=(x,y,on)=>{if(grid[y]?.[x]!==undefined)grid[y][x]=Boolean(on)}
 for(let i=8;i<size-8;i++){set(i,6,i%2===0);set(6,i,i%2===0)}
 for(const [cx,cy] of [[3,3],[size-4,3],[3,size-4]])for(let y=-4;y<5;y++)for(let x=-4;x<5;x++){const d=Math.max(Math.abs(x),Math.abs(y));set(cx+x,cy+y,d!==2&&d!==4)}
 const c=CENTRES[v-1],end=c.at(-1)
 for(const cy of c)for(const cx of c)if(!((cx===6&&cy===6)||(cx===6&&cy===end)||(cx===end&&cy===6)))
  for(let y=-2;y<3;y++)for(let x=-2;x<3;x++)set(cx+x,cy+y,Math.max(Math.abs(x),Math.abs(y))!==1)
 if(v>6){const code=remainder(v,0x1f25,12);for(let i=0;i<18;i++){const a=Math.floor(i/3),b=size-11+i%3;set(a,b,code>>i&1);set(b,a,code>>i&1)}}
 const format=(to,mask)=>{
  const code=remainder(mask,0x537,10)^0x5412 // level M is 00
  for(let i=0;i<15;i++){
   const on=Boolean(code>>i&1)
   to[i<6?i:i<8?i+1:size-15+i][8]=on
   to[8][i<8?size-1-i:i===8?7:14-i]=on
  }
  to[size-8][8]=true
 }
 format(grid,0)
 const free=grid.map(row=>row.map(v=>v===null))
 let at=0
 for(let right=size-1,up=true;right>0;right-=2,up=!up){
  if(right===6)right=5
  for(let i=0;i<size;i++)for(const x of [right,right-1]){
   const y=up?size-1-i:i
   if(free[y][x]){grid[y][x]=Boolean(woven[at>>3]>>(7-at%8)&1);at++}
  }
 }
 const made=MASKS.map((mask,n)=>{const g=grid.map((row,y)=>row.map((on,x)=>free[y][x]&&!mask(x,y)?!on:on));format(g,n);return g})
 return made.reduce((best,g)=>ugly(g)<ugly(best)?g:best)
}
/* How hard a pattern is to read: long runs, blocks, false corners, and too much of one colour. */
function ugly(g){
 let bad=0,dark=0
 for(const rows of [g,g[0].map((_,x)=>g.map(row=>row[x]))])for(const row of rows){
  const line=row.map(Number).join('')
  for(const run of line.match(/0{5,}|1{5,}/g)||[])bad+=run.length-2
  bad+=40*(line.match(/(?=10111010000|00001011101)/g)||[]).length
 }
 g.forEach((row,y)=>row.forEach((on,x)=>{dark+=on;if(x&&y&&on===g[y-1][x]&&on===row[x-1]&&on===g[y-1][x-1])bad+=3}))
 return bad+10*Math.floor(Math.abs(dark/g.length**2-.5)*20)
}
module.exports={qr}
