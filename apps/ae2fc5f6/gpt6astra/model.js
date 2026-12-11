export const LIMIT = 5.5;
export const SAMPLE = {version:1,queue:[{type:'move',distance:2},{type:'turn',degrees:90},{type:'jump',distance:1},{type:'move',distance:3}],robot:{x:0,z:0,heading:0}};
export function validate(data){
  const fail=()=>{throw new Error('Invalid snapshot. Expected version 1, a valid robot pose, and up to 100 instructions.');};
  const number=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
  if(!data||typeof data!=='object'||data.version!==1||!Array.isArray(data.queue)||data.queue.length>100)fail();
  const r=data.robot;if(!r||!number(r.x,-LIMIT,LIMIT)||!number(r.z,-LIMIT,LIMIT)||!number(r.heading,-360,360))fail();
  const queue=data.queue.map(s=>{if(!s||!['move','turn','jump'].includes(s.type))fail();const key=s.type==='turn'?'degrees':'distance';if(!number(s[key],key==='degrees'?-360:-12,key==='degrees'?360:12))fail();return {type:s.type,[key]:s[key]};});
  return {version:1,queue,robot:{x:r.x,z:r.z,heading:r.heading}};
}
export function targetPose(p,s,index){
  const target={...p};
  if(s.type==='turn')target.heading=p.heading+s.degrees;
  else{const a=p.heading*Math.PI/180;target.x+=Math.sin(a)*s.distance;target.z-=Math.cos(a)*s.distance;}
  if(Math.abs(target.x)>LIMIT+1e-8||Math.abs(target.z)>LIMIT+1e-8)throw new Error(`Step ${index+1} (index ${index}): ${s.type} would exit the arena. Stopped at the last valid pose.`);
  return target;
}
