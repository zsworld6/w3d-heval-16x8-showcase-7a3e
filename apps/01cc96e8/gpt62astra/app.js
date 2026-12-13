import {defaults,parameters,readProject,version} from './project.js';
import {generate,makeViewport} from './terrain.js';

const paths={import:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',export:'M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5',sliders:'M3 6h7m4 0h7M3 12h12m4 0h2M3 18h3m4 0h11M10 3v6m5 0v6M7 15v6',mountain:'M2 19 10 5l6 10 2-4 5 8ZM7 11l3 2 2-3',shuffle:'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c2 0 4-3 5-5m3-5c2-2 3-2 7-2m-3-3 3 3-3 3',refresh:'M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6m-5 5a8 8 0 0 0 14 4l3-3m0 6v-6h-6',image:'M3 4h18v16H3zM4 16l5-5 4 4 3-3 5 5M16 8h.1',download:'M12 3v13m-5-5 5 5 5-5M4 18v3h16v-3',cube:'m12 2 9 5v10l-9 5-9-5V7Zm-9 5 9 5 9-5m-9 5v10',drop:'M12 2S5 11 5 15a7 7 0 0 0 14 0c0-4-7-13-7-13Z',orbit:'M20 5c3 4-2 10-7 13s-10 3-11 0 4-9 10-12 8-2 8-1ZM8 8a6 6 0 1 0 9 7',brush:'m9 15 9-12 3 2-10 12m-2-3c-5-1-3 5-7 6 5 2 10 0 9-4z',grid:'M3 3h18v18H3zm6 0v18m6-18v18M3 9h18M3 15h18',mouse:'M7 10a5 5 0 0 1 10 0v6a5 5 0 0 1-10 0zm5-5v6'};
for(const icon of document.querySelectorAll('[data-i]')) icon.innerHTML=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[icon.dataset.i]}"/></svg>`;
const $=id=>document.getElementById(id),viewport=makeViewport($('canvas'));
let config={...defaults},heights=generate(config),activeBrush='raise',drawing=false,flattenHeight=0;
const settings={brushSize:160,brushStrength:.5,erosionIterations:100,rainStrength:.02,erosionStrength:.3,thermalRate:.1};
const brushParams=[['brushSize','Brush size',1,500,1,' m'],['brushStrength','Brush strength',.1,2,.1,'']];
const erosionParams=[['erosionIterations','Iterations',10,500,10,''],['rainStrength','Rain strength',.001,.1,.001,''],['erosionStrength','Erosion strength',.1,1,.05,''],['thermalRate','Thermal rate',.01,.5,.01,'']];
const notice=document.createElement('div');notice.id='notice';notice.setAttribute('role','alert');notice.hidden=true;document.querySelector('.intro').after(notice);
function report(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);notice.textContent=error?`Import failed: ${text}`:'';notice.hidden=!error}
function fieldId(key){return key==='size'?'terrainSize':key}
function syncField(spec,value){const [key,,min,max,step,unit]=spec,id=fieldId(key),input=$(id);input.value=value;input.style.setProperty('--pct',`${100*(value-min)/(max-min)}%`);$(id+'Value').value=(step===1?value:value.toFixed(String(step).split('.')[1]?.length||0))+unit}
function addFields(parent,specs,generation=false){
  for(const spec of specs){const [key,label,min,max,step]=spec,id=fieldId(key),field=document.createElement('div');field.className='field';field.innerHTML=`<label for="${id}">${label}<output id="${id}Value" for="${id}"></output></label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}">`;$(parent).append(field);$(id).addEventListener('input',()=>{const value=$(id).valueAsNumber;if(generation){config={...config,[key]:value};regenerate()}else settings[key]=value;syncField(spec,value)});syncField(spec,(generation?config:settings)[key])}
}
addFields('genFields',parameters,true);addFields('brushFields',brushParams);addFields('erosionFields',erosionParams);
function sync(){for(const spec of parameters)syncField(spec,config[spec[0]]);$('seed').value=config.seed;$('extent').textContent=`${config.size} × ${config.size} km`;$('resolution').textContent=`${config.resolution} × ${config.resolution}`;$('gridToggle').checked=viewport.grid.visible}
function regenerate(){heights=generate(config);viewport.replace(config,heights);sync();report('Terrain generated')}
$('regenerate').onclick=regenerate;
$('seed').oninput=()=>{if(Number.isSafeInteger($('seed').valueAsNumber)){config={...config,seed:$('seed').valueAsNumber};regenerate()}};
$('seed').onblur=()=>{$('seed').value=config.seed};$('randomizeSeed').onclick=()=>{config={...config,seed:Math.floor(Math.random()*1000000)};regenerate()};
$('gridToggle').onchange=()=>{viewport.grid.visible=$('gridToggle').checked;viewport.render()};
function setMode(mode){drawing=false;viewport.controls.enabled=mode==='orbit';for(const key of ['orbit','brush']){$(key).classList.toggle('on',mode===key);$(key).setAttribute('aria-pressed',mode===key)}$('hint').textContent=mode==='orbit'?'Drag to orbit':'Drag to sculpt';$('canvas').style.cursor=mode==='orbit'?'grab':'crosshair'}
function selectTab(tab){for(const button of document.querySelectorAll('[data-tab]')){const active=button.dataset.tab===tab;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',active);$(button.dataset.tab).hidden=!active}}
for(const button of document.querySelectorAll('[data-tab]'))button.onclick=()=>{selectTab(button.dataset.tab);setMode(button.dataset.tab==='sculpt'?'brush':'orbit')};
$('orbit').onclick=()=>setMode('orbit');$('brush').onclick=()=>{setMode('brush');selectTab('sculpt')};
window.addEventListener('keydown',event=>{if(event.key==='Tab'&&(event.target===document.body||event.target===$('canvas'))){event.preventDefault();setMode(viewport.controls.enabled?'brush':'orbit')}});
function chooseBrush(mode){activeBrush=mode;for(const button of $('brushModes').children)button.classList.toggle('on',button.dataset.mode===mode)}
for(const mode of ['raise','lower','smooth','flatten','mountain']){const button=document.createElement('button');button.dataset.mode=mode;button.textContent=mode[0].toUpperCase()+mode.slice(1);button.onclick=()=>chooseBrush(mode);$('brushModes').append(button)}
for(const [id,size,strength] of [['alaskanPreset',250,.8],['desertMountainPreset',200,.6]])$(id).onclick=()=>{chooseBrush('mountain');settings.brushSize=size;settings.brushStrength=strength;brushParams.forEach(spec=>syncField(spec,settings[spec[0]]))};
function stroke(event,first){
  const hit=viewport.pick(event);if(!hit)return;
  const count=config.resolution,size=config.size*1000,col=Math.round((hit.x/size+.5)*(count-1)),row=Math.round((hit.z/size+.5)*(count-1)),radius=Math.max(1,settings.brushSize/size*(count-1));if(first)flattenHeight=hit.y;
  for(let z=Math.max(0,Math.floor(row-radius));z<=Math.min(count-1,Math.ceil(row+radius));z++)for(let x=Math.max(0,Math.floor(col-radius));x<=Math.min(count-1,Math.ceil(col+radius));x++){
    const idx=z*count+x,weight=Math.max(0,1-Math.hypot(x-col,z-row)/radius)**2*settings.brushStrength;if(!weight)continue;
    if(activeBrush==='flatten')heights[idx]+=(flattenHeight-heights[idx])*Math.min(1,weight);
    else if(activeBrush==='smooth'){const neighbors=[idx-1,idx+1,idx-count,idx+count].filter(other=>other>=0&&other<heights.length&&Math.abs(other%count-x)<=1);heights[idx]+=(neighbors.reduce((sum,other)=>sum+heights[other],0)/neighbors.length-heights[idx])*Math.min(1,weight)}
    else heights[idx]+=weight*size*.011*(activeBrush==='lower'?-1:activeBrush==='mountain'?2.5+.4*Math.sin(x+z):1);
  }
  viewport.refresh();report('Terrain sculpted');
}
$('canvas').addEventListener('pointerdown',event=>{if(!viewport.controls.enabled&&event.button===0){drawing=true;$('canvas').setPointerCapture(event.pointerId);stroke(event,true)}});$('canvas').addEventListener('pointermove',event=>{if(drawing)stroke(event,false)});$('canvas').addEventListener('lostpointercapture',()=>drawing=false);
function erode(gentle){
  const count=config.resolution,steps=gentle?4:Math.ceil(settings.erosionIterations/10),rate=gentle?.12:Math.min(.45,settings.thermalRate+settings.rainStrength*settings.erosionStrength*4);
  const deltas=new Float64Array(heights.length);
  for(let step=0;step<steps;step++){
    deltas.fill(0);for(let row=1;row<count-1;row++)for(let col=1;col<count-1;col++){
      const idx=row*count+col;let lowest=idx;for(const neighbor of [idx-1,idx+1,idx-count,idx+count])if(heights[neighbor]<heights[lowest])lowest=neighbor;const sediment=(heights[idx]-heights[lowest])*rate;deltas[idx]-=sediment;deltas[lowest]+=sediment*.92;
    }for(let idx=0;idx<heights.length;idx++)heights[idx]+=deltas[idx];
  }viewport.refresh();report('Erosion applied');
}
$('gentleErosion').onclick=()=>erode(true);$('applyCustomErosion').onclick=()=>erode(false);$('createRiver').onclick=()=>{const count=config.resolution;for(let row=0;row<count;row++){const center=count*(.5+.17*Math.sin(row/count*6.5));for(let col=0;col<count;col++)heights[row*count+col]-=config.size*14*Math.exp(-(((col-center)/Math.max(1,count*.018))**2))}viewport.refresh();report('River channel created')};
function download(blob,name){const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
$('exportProject').onclick=()=>{const data={version,config,gridVisible:viewport.grid.visible,heightData:Array.from(heights)};download(new Blob([JSON.stringify(data)],{type:'application/json'}),'terrain-project.json');report('Project exported')};
$('exportHeightmap').onclick=()=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=config.resolution;const ctx=canvas.getContext('2d'),image=ctx.createImageData(canvas.width,canvas.height),[min,max]=viewport.range();for(let idx=0;idx<heights.length;idx++){image.data.fill((heights[idx]-min)/(max-min||1)*255,idx*4,idx*4+3);image.data[idx*4+3]=255}ctx.putImageData(image,0,0);canvas.toBlob(blob=>download(blob,'heightmap.png'));report('Heightmap exported')};
$('importProject').onclick=()=>$('projectFile').click();
let importSequence=0;
$('projectFile').onchange=async()=>{const file=$('projectFile').files[0];$('projectFile').value='';if(!file)return;const sequence=++importSequence;try{const next=readProject(await file.text());if(sequence!==importSequence)return;viewport.replace(next.config,next.heightData);config=next.config;heights=next.heightData;drawing=false;viewport.grid.visible=next.gridVisible;viewport.render();sync();report('Project imported')}catch(error){if(sequence===importSequence)report(error.message,true)}};
chooseBrush('raise');setMode('orbit');viewport.replace(config,heights);sync();
