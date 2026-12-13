import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

const byId=id=>document.getElementById(id);
const specs=[['amplitude','Amplitude','m',4,40,24],['wavelength','Wavelength','m',10,100,56],['phase','Phase','°',0,360,30],['resolution','Grid resolution','',16,192,128]];
function sync(id,value){const slider=byId(id+'-range');slider.value=value;slider.style.setProperty('--pos',100*(slider.value-slider.min)/(slider.max-slider.min)+'%')}
for(const [id,label,unit,min,max,value] of specs){
  const field=document.createElement('div');field.className='field';
  field.innerHTML=`<div class="fieldtop"><label for="${id}">${label}</label><div class="value"><input id="${id}" value="${value}" inputmode="decimal" autocomplete="off" aria-describedby="${id}-limits"><span class="unit">${unit}</span></div></div><input class="slider" id="${id}-range" type="range" aria-label="${label} slider" min="${min}" max="${max}" step="${id==='resolution'?1:0.1}"><div id="${id}-limits" class="limits"><span>${min}${unit}</span><span>${max}${unit}</span></div>`;
  byId('fields').append(field);sync(id,value);
  byId(id+'-range').oninput=event=>{byId(id).value=event.target.value;sync(id,event.target.value)};
  byId(id).oninput=event=>{if(event.target.value.trim()&&Number.isFinite(Number(event.target.value)))sync(id,event.target.value)};
}
const region=byId('scene'),scene=new THREE.Scene();scene.background=new THREE.Color('#101c28');scene.fog=new THREE.FogExp2('#101c28',.0018);
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));region.prepend(renderer.domElement);
const canvas=renderer.domElement;canvas.setAttribute('aria-label','Interactive three-dimensional seabed terrain');
const camera=new THREE.OrthographicCamera(-100,100,65,-65,.1,1600),controls=new OrbitControls(camera,canvas);
controls.enableDamping=true;controls.enablePan=false;controls.maxPolarAngle=Math.PI*.48;controls.minZoom=.55;controls.maxZoom=4.5;
scene.add(new THREE.HemisphereLight(0xf2ffff,0x6c9bb0,1.8));const sun=new THREE.DirectionalLight(0xfff1d9,2);sun.position.set(-60,110,50);scene.add(sun);
const grid=new THREE.GridHelper(1800,180,0x456276,0x456276);grid.material.transparent=true;grid.material.opacity=.25;scene.add(grid);
let model,terrain,probe,depth;
function hash(ix,iz){const value=Math.sin(ix*127.1+iz*311.7)*43758.5453;return value-Math.floor(value)}
function noise(px,pz){const ix=Math.floor(px),iz=Math.floor(pz);let ux=px-ix,uz=pz-iz;ux=ux*ux*(3-2*ux);uz=uz*uz*(3-2*uz);const lerp=THREE.MathUtils.lerp;return lerp(lerp(hash(ix,iz),hash(ix+1,iz),ux),lerp(hash(ix,iz+1),hash(ix+1,iz+1),ux),uz)}
function relief(px,pz,config){
  const phase=config.phase*Math.PI/180,along=px/config.wavelength,across=pz/config.wavelength;
  const warp=noise(along*1.8+4,across*1.8+phase)*.64,ridge=(1+Math.cos(6.283*(across+along*.33+warp)+phase))*.5;
  const variation=noise(along*1.65+8,across*1.65+2),detail=noise(along*6+3,across*6)+.45*noise(along*13,across*13)+.2*noise(along*29,across*29);
  return -config.amplitude*(1.55-Math.min(1.47,.09+ridge**1.35*(.34+.98*variation)+variation*.27+detail*.105));
}
const stops=['#173e7b','#1866a5','#188db6','#2eaead','#69c4ac','#b5d3a2','#eadcaa'].map(color=>new THREE.Color(color));
function surfaceMaterial(amp){
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
  material.onBeforeCompile=shader=>{shader.uniforms.interval={value:amp/19};shader.vertexShader='varying float altitude;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\naltitude=position.y;');shader.fragmentShader='varying float altitude; uniform float interval;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    float level=altitude/interval;
    float dist=abs(fract(level+0.5)-0.5);
    float width=max(fwidth(level),0.008);
    diffuseColor.rgb *= 0.70+0.30*smoothstep(0.012,0.012+width*0.82,dist);
  `)};return material;
}
function dispose(group){group.traverse(child=>{child.geometry?.dispose();child.material?.dispose()});scene.remove(group)}
function clearProbe(){if(probe)dispose(probe);probe=null;for(const axis of ['x','y','z'])byId('p'+axis).textContent='—';byId('probeStatus').textContent='Select a point on the terrain to inspect its coordinates.'}
function lines(points,color,opacity){return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points.map(point=>new THREE.Vector3(...point))),new THREE.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false}))}
function build(config){
  clearProbe();if(model)dispose(model);model=new THREE.Group();scene.add(model);
  const count=config.resolution,geo=new THREE.PlaneGeometry(120,96,count-1,count-1).rotateX(-Math.PI/2),pos=geo.attributes.position,colors=[],tint=new THREE.Color();
  for(let index=0;index<pos.count;index++){
    const height=relief(pos.getX(index),pos.getZ(index),config);pos.setY(index,height);
    const level=THREE.MathUtils.clamp((height/config.amplitude+1.38)/1.2,0,.99999)*(stops.length-1),band=Math.floor(level);
    tint.copy(stops[band]).lerp(stops[band+1],level-band);colors.push(tint.r,tint.g,tint.b);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.computeVertexNormals();terrain=new THREE.Mesh(geo,surfaceMaterial(config.amplitude));model.add(terrain);
  depth=-config.amplitude*1.56;const sidePoints=[],sideColors=[],dark=new THREE.Color('#112b46'),light=new THREE.Color();
  function edge(first,last){for(const [index,bottom] of [[first,false],[first,true],[last,false],[last,false],[first,true],[last,true]]){sidePoints.push(pos.getX(index),bottom?depth:pos.getY(index),pos.getZ(index));light.fromBufferAttribute(geo.attributes.color,index).multiplyScalar(.49);const color=bottom?dark:light;sideColors.push(color.r,color.g,color.b)}}
  for(let index=0;index<count-1;index++){edge(index,index+1);edge((count-1)*count+index,(count-1)*count+index+1);edge(index*count,(index+1)*count);edge(index*count+count-1,(index+1)*count+count-1)}
  const sides=new THREE.BufferGeometry();sides.setAttribute('position',new THREE.Float32BufferAttribute(sidePoints,3));sides.setAttribute('color',new THREE.Float32BufferAttribute(sideColors,3));model.add(new THREE.Mesh(sides,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide})));
  model.add(new THREE.Mesh(new THREE.PlaneGeometry(120,96).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0x82d8ee,transparent:true,opacity:.075,side:THREE.DoubleSide,depthWrite:false})));
  const corners=[[-60,0,-48],[60,0,-48],[60,0,48],[-60,0,48]],rim=[],frame=[];corners.forEach((corner,index)=>{rim.push(corner,corners[(index+1)%4]);frame.push(corner,[corner[0],depth,corner[2]])});model.add(lines(rim,0x88d7e5,.52),lines(frame,0x81c3d4,.18));
  grid.position.y=depth-.5;controls.target.y=depth*.47;controls.update();resize();
}
function scale(){document.querySelector('.scale b').style.width=20*region.clientHeight*camera.zoom/(camera.top-camera.bottom)+'px'}
function resize(){const width=region.clientWidth,height=region.clientHeight,aspect=width/height,viewHeight=Math.max(112+(Math.abs(depth||37)-37)*.72,170/aspect);camera.left=-viewHeight*aspect/2;camera.right=-camera.left;camera.top=viewHeight/2;camera.bottom=-camera.top;camera.updateProjectionMatrix();renderer.setSize(width,height,false);scale()}
function defaultView(){camera.position.set(123,91,155);controls.target.set(0,-18,0);camera.zoom=1;camera.updateProjectionMatrix();controls.update()}
const defaults=Object.fromEntries(specs.map(([id,,,,,value])=>[id,value]));defaultView();build(defaults);new ResizeObserver(resize).observe(region);controls.addEventListener('change',scale);
byId('params').addEventListener('submit',event=>{
  event.preventDefault();const config={};let message='';
  for(const [id,label,,min,max] of specs){const input=byId(id),text=input.value.trim(),value=Number(text),invalid=!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(text)||!Number.isFinite(value)||value<min||value>max||(id==='resolution'&&!Number.isInteger(value));input.setAttribute('aria-invalid',String(invalid));if(invalid&&!message)message=`${label} must be ${id==='resolution'?'a whole number':'a number'} from ${min} to ${max}.`;config[id]=value}
  byId('error').textContent=message;byId('error').hidden=!message;if(!message)build(config);
});
byId('reset').onclick=()=>{for(const [id,,,,,value] of specs){byId(id).value=value;byId(id).removeAttribute('aria-invalid');sync(id,value)}byId('error').hidden=true;defaultView();build(defaults)};
const ray=new THREE.Raycaster();let press=null;
canvas.addEventListener('pointerdown',event=>{if(!event.isPrimary||event.button!==0){press=null;return}press={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false}});
canvas.addEventListener('pointermove',event=>{if(press&&Math.hypot(event.clientX-press.x,event.clientY-press.y)>4)press.moved=true});
canvas.addEventListener('pointercancel',()=>{press=null});
canvas.addEventListener('pointerup',event=>{
  const start=press;press=null;if(!start||start.moved||event.pointerId!==start.id||Math.hypot(event.clientX-start.x,event.clientY-start.y)>4)return;
  const rect=canvas.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2(2*(event.clientX-rect.left)/rect.width-1,1-2*(event.clientY-rect.top)/rect.height),camera);const hit=ray.intersectObject(terrain)[0];if(!hit)return;
  const positions=terrain.geometry.attributes.position,vertex=new THREE.Vector3(),nearest=new THREE.Vector3();let distance=Infinity,selected=0;
  for(let index=0;index<positions.count;index++){vertex.fromBufferAttribute(positions,index);const squared=vertex.distanceToSquared(hit.point);if(squared<distance){nearest.copy(vertex);distance=squared;selected=index}}
  clearProbe();probe=new THREE.Group();const dot=new THREE.Mesh(new THREE.SphereGeometry(1,16,12),new THREE.MeshBasicMaterial({color:0xff9c54,depthTest:false}));dot.renderOrder=5;probe.add(dot);
  const ring=new THREE.Mesh(new THREE.RingGeometry(1.65,2.05,32),new THREE.MeshBasicMaterial({color:0xffcb92,side:THREE.DoubleSide,depthTest:false}));ring.renderOrder=5;ring.rotation.x=-Math.PI/2;probe.add(ring);probe.position.copy(nearest);scene.add(probe);
  for(const axis of ['x','y','z'])byId('p'+axis).textContent=nearest[axis].toFixed(2);byId('probeStatus').textContent=`Vertex ${selected.toLocaleString()} selected · Surface coordinates`;
});
renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera)});
