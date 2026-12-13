export const types={move:{field:'distance',min:-12,max:12,unit:'u',initial:1},turn:{field:'degrees',min:-360,max:360,unit:'°',initial:90},jump:{field:'distance',min:0,max:12,unit:'u',initial:1}};
export const origin=()=>({x:0,z:0,heading:0});
const inRange=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
export function validate(snapshot){
  if(!record(snapshot)||snapshot.version!==1||!Array.isArray(snapshot.queue)||snapshot.queue.length>100)throw Error('Expected a version 1 snapshot with up to 100 steps.');
  const robot=snapshot.robot;
  if(!record(robot)||!inRange(robot.x,-6,6)||!inRange(robot.z,-6,6)||!inRange(robot.heading,-360,360))throw Error('Robot pose is invalid or outside its range.');
  const queue=snapshot.queue.map((step,index)=>{
    if(!record(step)||typeof step.type!=='string'||!Object.hasOwn(types,step.type))throw Error(`Unknown instruction at step ${index+1}.`);
    const {field,min,max}=types[step.type];
    if(!inRange(step[field],min,max))throw Error(`Step ${index+1}: ${field} must be ${min} to ${max}.`);
    return {type:step.type,[field]:step[field]};
  });
  return {version:1,queue,robot:{x:robot.x,z:robot.z,heading:robot.heading}};
}
export function destination(pose,step,index){
  if(step.type==='turn')return {...pose,heading:pose.heading+step.degrees};
  const angle=pose.heading*Math.PI/180;
  const x=pose.x+Math.sin(angle)*step.distance,z=pose.z+Math.cos(angle)*step.distance;
  if(Math.abs(x)>6+1e-9||Math.abs(z)>6+1e-9)throw Error(`Step ${index+1} (index ${index}): ${step.type} would exit the arena.`);
  return {...pose,x:Math.min(6,Math.max(-6,x)),z:Math.min(6,Math.max(-6,z))};
}
