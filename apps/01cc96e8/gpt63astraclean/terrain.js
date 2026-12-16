import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'

export const defaults = {
  size: 5, resolution: 256, seed: 482736, geologicalComplexity: 1,
  domainWarping: .5, reliefAmplitude: 2, featureScale: 1.5,
  terrainType: 'continental', advancedMode: true
}
export const generation = [
  ['size','Terrain Size',1,20,1,' km'],
  ['geologicalComplexity','Geological Complexity',0,2,.1],
  ['domainWarping','Domain Warping',0,1,.05],
  ['reliefAmplitude','Relief Amplitude',.2,4,.1,'×'],
  ['featureScale','Feature Scale',.1,3,.1,'×']
]
export const version = '1.0.0'
const types = ['continental','island_chain','mountain_range','valley_system','plateau','coastal','desert','volcanic','glacier','canyon']

export function parseProject(text) {
  if (!text.trim()) throw Error('The project file is empty.')
  let project
  try { project = JSON.parse(text) } catch { throw Error('Malformed JSON file.') }
  if (project?.version !== version) throw Error('Unsupported project version.')
  const {config, heightData, gridVisible} = project
  if (!config || typeof config !== 'object') throw Error('Missing generation configuration.')
  for (const [key,label,min,max] of generation) {
    if (!Number.isFinite(config[key]) || config[key] < min || config[key] > max)
      throw Error(`Invalid ${label}.`)
  }
  if (!Number.isSafeInteger(config.seed) || !Number.isInteger(config.size) ||
      !Number.isInteger(config.resolution) || config.resolution < 2 || config.resolution > 1024 ||
      !types.includes(config.terrainType) || typeof config.advancedMode !== 'boolean')
    throw Error('Invalid generation configuration.')
  if (typeof gridVisible !== 'boolean') throw Error('Invalid grid visibility.')
  if (!Array.isArray(heightData) || heightData.length !== config.resolution ** 2)
    throw Error('Height array length does not match resolution.')
  if (!heightData.every(value => Number.isFinite(value) && Number.isFinite(Math.fround(value))))
    throw Error('Heights must be finite numbers within mesh range.')
  return {config, heightData: new Float64Array(heightData), gridVisible}
}

const perlin = new ImprovedNoise()
export function generate(config) {
  const {resolution,seed,domainWarping,featureScale,geologicalComplexity,reliefAmplitude} = config
  const heights = new Float64Array(resolution ** 2)
  const offset = (seed * .61803398875 % 1) * 256
  const noise = (east,south,layer) => perlin.noise(east+offset,south-offset,offset+layer*7.37)
  for (let index=0; index<heights.length; index++) {
    const east = index%resolution/(resolution-1)-.5
    const south = Math.floor(index/resolution)/(resolution-1)-.5
    const horizontal = east + domainWarping*.28*noise(east*3,south*3,1)
    const vertical = south + domainWarping*.28*noise(east*3,south*3,2)
    const range = (center,depth,width,length) => Math.exp(-(((horizontal-center)/width)**2 + ((vertical-depth)/length)**2))
    let mass = .84*range(-.07,-.04,.23,.26) + .71*range(.25,-.22,.19,.24) + .55*range(-.34,.16,.17,.22) + .42*range(.29,.2,.16,.17)
    if (config.terrainType==='plateau') mass = Math.min(1,mass*2)
    if (config.terrainType==='canyon' || config.terrainType==='valley_system') mass = 1-range(0,0,.12,2)
    if (config.terrainType==='volcanic') mass = range(0,0,.22,.22)-.5*range(0,0,.05,.05)
    let frequency = 6/featureScale
    let detail = 0, weight = 1, amplitude = .58
    for (let octave=0; octave<(config.advancedMode ? 7 : 4); octave++) {
      const ridge = Math.max(0,1-Math.abs(noise(horizontal*frequency,vertical*frequency,octave+3))*1.65)**2
      detail += amplitude*ridge*weight
      weight = Math.min(1,.24+ridge*1.6)
      frequency *= 2.08
      amplitude *= .48
    }
    mass *= 1-.84*(Math.max(Math.abs(east),Math.abs(south))*2)**5
    const relief = .12+mass*.88
    heights[index] = config.size*1000*reliefAmplitude*.15*(mass*.39 + relief*(.17+(detail-.12)*geologicalComplexity))
  }
  return heights
}

export function sculpt({config,heightData},centerX,centerY,radius,strength,mode,target) {
  const count = config.resolution
  const previous = mode==='Smooth' ? heightData.slice() : heightData
  for (let row=Math.max(0,Math.floor(centerY-radius)); row<=Math.min(count-1,centerY+radius); row++) {
    for (let col=Math.max(0,Math.floor(centerX-radius)); col<=Math.min(count-1,centerX+radius); col++) {
      const distance = Math.hypot(col-centerX,row-centerY)/radius
      if (distance>=1) continue
      const index = row*count+col
      const amount = strength*(1-distance**2)**2
      let delta = mode==='Lower' ? -32 : 32
      if (mode==='Mountain') delta = 120*(1-distance)*(.7+.6*Math.random())
      if (mode==='Flatten') delta = (target-previous[index])*.5
      if (mode==='Smooth') {
        const average = [index-count,index+count,index-(col>0),index+(col<count-1)].reduce((sum,key)=>sum+(previous[key]??previous[index]),0)/4
        delta = (average-previous[index])*.5
      }
      heightData[index] += delta*amount
    }
  }
}

export function erode({config,heightData},settings,preset) {
  const count = config.resolution
  const spacing = config.size*1000/(count-1)
  if (preset==='Create River') {
    for (let row=0;row<count;row++) {
      const center = count*(.5+.09*Math.sin(row/count*12))
      for (let col=0;col<count;col++) heightData[row*count+col] -= 95*Math.exp(-(((col-center)/(.024*count))**2))
    }
    return
  }
  const {iterations,rainStrength,thermalRate,erosionStrength} = settings
  const delta = new Float64Array(heightData.length)
  const passes = Math.min(iterations,Math.ceil(24000000/heightData.length))
  for (let pass=0;pass<passes;pass++) {
    delta.fill(0)
    for (let index=0;index<heightData.length;index++) {
      const col = index%count
      let lowest = index
      if (col && heightData[index-1]<heightData[lowest]) lowest=index-1
      if (col<count-1 && heightData[index+1]<heightData[lowest]) lowest=index+1
      if (heightData[index-count]<heightData[lowest]) lowest=index-count
      if (heightData[index+count]<heightData[lowest]) lowest=index+count
      const slope = heightData[index]-heightData[lowest]
      const runoff = rainStrength*erosionStrength*slope
      const slide = thermalRate*Math.max(0,slope-spacing*.55)*.32
      delta[index] -= slide+runoff
      delta[lowest] += slide+runoff*.55
    }
    for (let index=0;index<heightData.length;index++) heightData[index]+=delta[index]
  }
}
