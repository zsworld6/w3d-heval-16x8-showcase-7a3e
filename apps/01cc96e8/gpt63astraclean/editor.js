import {defaults,generation,generate,parseProject,version,sculpt,erode} from './terrain.js'
import {fit,refresh,controls,hit,clearCursor,zoom,grid,draw} from './view.js'

const byId = id => document.getElementById(id)
const icons = {
  upload:'M4 15v5h16v-5M12 15V3m-5 5 5-5 5 5',
  download:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
  image:'M3 3h18v18H3zM3 17l5-5 3 3 5-6 5 6M9 8a1 1 0 1 0 -2 0 1 1 0 1 0 2 0',
  mountain:'M2 19 10 4l4 7 3-5 6 13zM7 10l3 2 2-2',
  brush:'M9 14 19 3q4-1 2 3L11 17M3 21c4-3 0-5 5-7 5 0 6 8-5 7z',
  drop:'M12 2C10 6 5 10 5 14a7 7 0 0 0 14 0c0-4-5-8-7-12zM9 14q0 3 3 3',
  reset:'M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7',
  dice:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M8 8h.1M16 8h.1M12 12h.1M8 16h.1M16 16h.1',
  grid:'M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18',
  orbit:'M19 11a7 9 0 1 1-14 0 7 9 0 1 1 14 0M3 9c-9 13 27 3 17-2m-1 0 1 4 3-3',
  plus:'M4 12h16M12 4v16',minus:'M4 12h16',focus:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M9 12h6m-3-3v6',
  mouse:'M5 10a7 7 0 1 1 14 0v5a7 7 0 1 1-14 0zM5 11h14M12 3v8',
  scroll:'M5 10a7 7 0 1 1 14 0v5a7 7 0 1 1-14 0zM12 7v4'
}
for (const element of document.querySelectorAll('[data-icon]')) {
  element.insertAdjacentHTML('afterbegin',`<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[element.dataset.icon]}"/></svg>`)
}

let state = {config:{...defaults},heightData:generate(defaults),gridVisible:true}
const brush = {brushSize:150,brushStrength:.5}
const erosion = {erosionIterations:100,rainStrength:.02,erosionStrength:.3,thermalRate:.1}
const seed = byId('seed')
const gridToggle = byId('gridToggle')
const updates = {}
function sliders(container,fields,settings) {
  for (const [key,label,min,max,step,suffix=''] of fields) {
    const id = key==='size'?'terrainSize':key
    byId(container).insertAdjacentHTML('beforeend',`<label for="${id}">${label}<output id="${id}Value"></output></label><input id="${id}" type="range" min="${min}" max="${max}" step="${step}">`)
    const input=byId(id)
    updates[key]=value=>{
      const digits=String(step).split('.')[1]?.length || 0
      const fractionalStep=Math.abs(value/step-Math.round(value/step))>1e-8
      input.step=fractionalStep?'any':step
      input.value=value
      input.style.setProperty('--fill',`${100*(value-min)/(max-min)}%`)
      byId(id+'Value').value=(fractionalStep?String(value):value.toFixed(digits))+suffix
    }
    input.oninput=()=>{
      input.step=step
      const value=input.valueAsNumber
      updates[key](value)
      if (settings) settings[key]=value
      else regenerate({...state.config,[key]:value})
    }
    if (settings) updates[key](settings[key])
  }
}
sliders('generation',generation)
sliders('brushSettings',[
  ['brushSize','Brush Size',1,500,1,' m'],['brushStrength','Brush Strength',.1,2,.1]
],brush)
sliders('erosion',[
  ['erosionIterations','Iterations',10,500,10],['rainStrength','Rain Strength',.001,.1,.001],
  ['erosionStrength','Erosion Strength',.1,1,.05],['thermalRate','Thermal Rate',.01,.5,.01]
],erosion)

function sync() {
  for (const [key] of generation) updates[key](state.config[key])
  seed.value=state.config.seed
  gridToggle.checked=state.gridVisible
  byId('resolution').textContent=`${state.config.resolution} × ${state.config.resolution}`
  refresh(state)
}
function regenerate(config) {
  const resized=config.size!==state.config.size
  state={config,heightData:generate(config),gridVisible:state.gridVisible}
  sync()
  if (resized) fit(config.size)
}
seed.onchange=()=>{
  if (Number.isSafeInteger(seed.valueAsNumber)) regenerate({...state.config,seed:seed.valueAsNumber})
  else seed.value=state.config.seed
}
byId('randomizeSeed').onclick=()=>regenerate({...state.config,seed:Math.floor(Math.random()*1000000)})
byId('reset').onclick=()=>regenerate({...defaults})
gridToggle.onchange=()=>{
  state.gridVisible=grid.visible=gridToggle.checked
  draw()
}
const presets=[
  {iterations:130,rainStrength:.07,erosionStrength:.65,thermalRate:.03},
  {iterations:180,rainStrength:.01,erosionStrength:.25,thermalRate:.25},
  {iterations:50,rainStrength:.015,erosionStrength:.2,thermalRate:.02}
]
function apply(settings,preset) {
  erode(state,settings,preset)
  refresh(state)
}
document.querySelectorAll('#presets button').forEach((button,index)=>{
  button.onclick=()=>apply(presets[index],button.textContent)
})
byId('applyCustomErosion').onclick=()=>apply({...erosion,iterations:erosion.erosionIterations})

function select(selector,index) {
  document.querySelectorAll(selector).forEach((button,position)=>button.classList.toggle('active',position===index))
}
const canvas=byId('canvas')
let drawing=false, target, tool='Raise'
function mode(isBrush) {
  drawing=false
  controls.enabled=!isBrush
  select('#mode button',Number(isBrush))
  canvas.style.cursor=isBrush?'crosshair':'grab'
  byId('drag').lastChild.textContent=isBrush?'Left drag to sculpt':'Left drag to orbit'
  document.querySelector('footer span:nth-child(2)').hidden=isBrush
  clearCursor()
}
function tab(index) {
  select('nav button',index)
  document.querySelectorAll('#panels section').forEach((panel,position)=>panel.hidden=index!==position)
  mode(index===1)
}
document.querySelectorAll('nav button').forEach((button,index)=>button.onclick=()=>tab(index))
document.querySelectorAll('#mode button').forEach((button,index)=>button.onclick=()=>mode(index===1))
document.querySelectorAll('#brushes button').forEach((button,index)=>button.onclick=()=>{
  select('#brushes button',index)
  tool=button.textContent
  mode(true)
})
document.querySelectorAll('#tools button').forEach((button,index)=>button.onclick=()=>{
  if (index===2) fit(state.config.size)
  else zoom(index===0?1.25:.8)
})
document.addEventListener('keydown',event=>{
  if (event.key==='Tab' && event.target.tagName!=='INPUT') {
    event.preventDefault()
    mode(controls.enabled)
  }
})
function paint(event,start=false) {
  if (controls.enabled) return
  const size=state.config.size*1000
  const segments=state.config.resolution-1
  const radius=Math.max(brush.brushSize,size/segments*1.25)
  const point=hit(event,radius)
  if (!point || !drawing) return
  if (start || target===undefined) target=point.y
  sculpt(state,(point.x/size+.5)*segments,(point.z/size+.5)*segments,radius/size*segments,brush.brushStrength,tool,target)
  refresh(state)
}
canvas.onpointerdown=event=>{
  if (controls.enabled || event.button!==0) return
  canvas.setPointerCapture(event.pointerId)
  drawing=true
  paint(event,true)
}
canvas.onpointermove=event=>paint(event)
canvas.onpointerup=canvas.onpointercancel=()=>{drawing=false;target=undefined}
canvas.onpointerleave=clearCursor
canvas.addEventListener('wheel',event=>{
  if (controls.enabled) return
  event.preventDefault()
  zoom(event.deltaY>0?.95:1/.95)
},{passive:false})

function download(blob,name) {
  const link=document.createElement('a')
  link.download=name
  link.href=URL.createObjectURL(blob)
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
byId('exportHeightmap').onclick=()=>byId('map').toBlob(blob=>download(blob,'heightmap.png'))
byId('exportProject').onclick=()=>{
  const {config,heightData,gridVisible}=state
  const json=JSON.stringify({version,config,gridVisible,heightData:Array.from(heightData),seed:config.seed,timestamp:Date.now()})
  download(new Blob([json],{type:'application/json'}),'weltbuilder.json')
}
const file=byId('file')
const message=byId('message')
let timeout
byId('importProject').onclick=()=>file.click()
file.onchange=async()=>{
  const selected=file.files[0]
  if (!selected) return
  file.value=''
  clearTimeout(timeout)
  try {
    const project=parseProject(await selected.text())
    state=project
    drawing=false
    clearCursor()
    sync()
    message.textContent='Project imported'
  } catch (error) {
    message.textContent=`Import failed: ${error.message}`
  }
  message.hidden=false
  timeout=setTimeout(()=>message.hidden=true,5000)
}
select('#brushes button',0)
sync()
fit(state.config.size)
tab(0)
