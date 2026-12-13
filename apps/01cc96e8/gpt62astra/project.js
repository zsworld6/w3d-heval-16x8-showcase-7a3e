export const version = '1.0.0';
export const defaults = {size:5,resolution:256,geologicalComplexity:1,domainWarping:.5,reliefAmplitude:2,featureScale:1.5,seed:42817,terrainType:'continental',advancedMode:true};
export const parameters = [
  ['size','Terrain size',1,20,1,' km'],
  ['geologicalComplexity','Geological complexity',0,2,.1,''],
  ['domainWarping','Domain warping',0,1,.05,''],
  ['reliefAmplitude','Relief amplitude',.2,4,.1,'×'],
  ['featureScale','Feature scale',.1,3,.1,'×']
];
export function readProject(text){
  if (!text.trim()) throw Error('The file is empty.');
  let data;
  try {data=JSON.parse(text)} catch {throw Error('The file is not valid JSON.')}
  if(data?.version!==version) throw Error('Unsupported or missing project version.');
  const config=data.config;
  if(!config || typeof config!=='object' || Array.isArray(config)) throw Error('Missing generation configuration.');
  for (const [key,label,min,max,step] of parameters) {
    const steps=(config[key]-min)/step;
    if (!Number.isFinite(config[key]) || config[key]<min || config[key]>max || Math.abs(steps-Math.round(steps))>1e-8) throw Error(`Invalid ${label.toLowerCase()}.`);
  }
  if(!Number.isSafeInteger(config.resolution)||config.resolution<2||config.resolution>1024) throw Error('Resolution must be an integer from 2 to 1024.');
  if(!Number.isSafeInteger(config.seed)) throw Error('Invalid world seed.');
  if(typeof config.advancedMode!=='boolean') throw Error('Invalid advanced mode flag.');
  if(!['continental','island_chain','mountain_range','valley_system','plateau','coastal','desert','volcanic','glacier','canyon'].includes(config.terrainType)) throw Error('Unknown terrain type.');
  if(typeof data.gridVisible!=='boolean') throw Error('Grid visibility must be true or false.');
  if(!Array.isArray(data.heightData)||data.heightData.length!==config.resolution**2) throw Error('Height array length does not match the resolution.');
  if(!data.heightData.every(height=>Number.isFinite(height)&&Number.isFinite(Math.fround(height)))) throw Error('Heights must be finite terrain numbers.');
  return {config,heightData:Float64Array.from(data.heightData),gridVisible:data.gridVisible};
}
