export const IDS = ['dedicated-1','dedicated-2','dedicated-3','dedicated-4','dedicated-5','mobile-1','mobile-2'];
export function validateData(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.tubes) || data.tubes.length !== IDS.length) throw new Error('Expected version 1 and exactly seven tubes.');
  const seen = new Set();
  for (const tube of data.tubes) {
    if (!tube || !IDS.includes(tube.id) || seen.has(tube.id)) throw new Error('Tube IDs must be unique and match the scene.');
    if (!Number.isFinite(tube.rate) || tube.rate < 0 || tube.rate > 100) throw new Error('Rates must be numbers between 0 and 100.');
    if (!Number.isFinite(tube.initialOffset) || tube.initialOffset < 0 || tube.initialOffset >= 1) throw new Error('Initial offsets must be numbers in [0, 1).');
    seen.add(tube.id);
  }
  return IDS.map(id => ({...data.tubes.find(t => t.id === id)}));
}
export class Playback {
  constructor(){this.time=0;this.playing=false;this.speed=1;this.direction=1;this.last=null;this.data=[];}
  tick(now){if(this.last!==null && this.playing) this.time+=(now-this.last)/1000*this.speed*this.direction;this.last=now;}
  reset(){this.time=0;this.playing=false;}
  step(){if(!this.playing)this.time+=this.direction*this.speed/60;}
  offsets(){return this.data.map(t=>((t.initialOffset-t.rate*this.time)%1+1)%1);}
}
