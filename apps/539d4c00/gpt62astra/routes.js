export function parseRoute(text){
  const data=JSON.parse(text), frames=Array.isArray(data)?data:data?.keyframes;
  if(!Array.isArray(frames)||!frames.length)throw Error('Provide a non-empty keyframe array.');
  let previous=-1;
  return frames.map((frame,index)=>{
    const time=frame?.time??frame?.t, raw=frame?.position??frame?.translation;
    const position=Array.isArray(raw)?raw:[raw?.x,raw?.y,raw?.z];
    if(!Number.isFinite(time)||time<0||time<=previous)throw Error(`Keyframe ${index+1}: times must be non-negative and increasing.`);
    if(position.length!==3||!position.every(Number.isFinite))throw Error(`Keyframe ${index+1}: position needs three finite numbers.`);
    previous=time;return {time,position};
  });
}
export function sample(frames,time){const next=frames.findIndex(frame=>frame.time>=time);if(next<0)return frames.at(-1).position;if(!next)return frames[0].position;const start=frames[next-1],end=frames[next],amount=(time-start.time)/(end.time-start.time);return start.position.map((value,index)=>value+(end.position[index]-value)*amount)}
export function format(frames){return '[\n'+frames.map(frame=>`  { "time": ${frame.time},\n    "position": [${frame.position.join(', ')}] }`).join(',\n')+'\n]'}
