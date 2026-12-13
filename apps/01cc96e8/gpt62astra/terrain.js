import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {SimplexNoise} from 'three/addons/math/SimplexNoise.js';

export function generate(config){
  let state=config.seed|0;
  const noise=new SimplexNoise({random(){state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296}});
  const sample=(x,z)=>noise.noise(x,z);
  const heights=new Float64Array(config.resolution**2);
  for(let row=0;row<config.resolution;row++) for(let col=0;col<config.resolution;col++){
    const x=col/(config.resolution-1)*2-1,z=row/(config.resolution-1)*2-1;
    const freq=config.featureScale/1.5;
    const east=x*freq+.26*config.domainWarping*sample(2*x+14,2*z),north=z*freq+.26*config.domainWarping*sample(2*x-2,2*z-9);
    const ridge=(cx,cz,length,width,angle)=>{const dx=east-cx,dz=north-cz,along=dx*Math.cos(angle)+dz*Math.sin(angle),across=-dx*Math.sin(angle)+dz*Math.cos(angle);return Math.max(0,1-Math.sqrt((along/length)**2+(across/width)**2))};
    const backbone=Math.max(ridge(-.18,-.06,1.15,.52,-.62),ridge(.32,.17,.85,.38,.86)*.82,ridge(-.42,.42,.64,.31,-.9)*.67,ridge(.22,-.48,.69,.4,-.18)*.74);
    let detail=0,amp=.53,frequency=2.1;
    for(let octave=0;octave<6;octave++) {detail+=amp*(1-Math.abs(sample(east*frequency+31,north*frequency+16)))**2;amp*=.48;frequency*=2.08}
    const hill=.09+.06*sample(x*2,z*2)+backbone*(.66+.52*detail)+detail*(.09+.11*config.geologicalComplexity);
    heights[row*config.resolution+col]=Math.max(0,hill)*config.reliefAmplitude*config.size*117;
  }
  return heights;
}

export function makeViewport(canvas){
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,1,160000);
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  const controls=new OrbitControls(camera,canvas);
  controls.target.set(0,260,0);camera.position.set(6200,5550,8200);controls.maxPolarAngle=Math.PI*.49;controls.minZoom=.15;controls.maxZoom=14;controls.update();
  scene.add(new THREE.HemisphereLight(0xfffef2,0xb3bca2,1.75));
  const sun=new THREE.DirectionalLight(0xfff8df,2.2);sun.position.set(-.7,1.1,-.45);scene.add(sun);
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
  const uniforms={interval:{value:30},base:{value:0}};
  material.onBeforeCompile=shader=>{
    shader.uniforms.interval=uniforms.interval;shader.uniforms.base=uniforms.base;
    shader.vertexShader='varying float elevation;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nelevation=position.y;');
    shader.fragmentShader='varying float elevation; uniform float interval;uniform float base;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float level=(elevation-base)/interval;
      float d=abs(fract(level+.5)-.5)/max(fwidth(level),.0001);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.43, (1.-smoothstep(.15,.80,d))*.65);`);
  };
  const wallMaterial=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide});
  const top=new THREE.Mesh(new THREE.BufferGeometry(),material),wall=new THREE.Mesh(new THREE.BufferGeometry(),wallMaterial);scene.add(top,wall);
  const grid=new THREE.GridHelper(24000,96,0x96a38f,0xb6c0ab);grid.material.transparent=true;grid.material.opacity=.48;scene.add(grid);
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=128;
  const context=shadowCanvas.getContext('2d'),gradient=context.createRadialGradient(64,64,12,64,64,64);gradient.addColorStop(0,'rgba(51,66,43,.32)');gradient.addColorStop(.66,'rgba(51,66,43,.16)');gradient.addColorStop(1,'rgba(51,66,43,0)');context.fillStyle=gradient;context.fillRect(0,0,128,128);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false}));shadow.rotation.x=-Math.PI/2;scene.add(shadow);
  let config,heights,min,max;
  const palette=['#506e4a','#6f865a','#8d9f73','#a8ad8b','#b3b29a','#d0d0c0','#eeeee5','#fffef5'].map(hex=>new THREE.Color(hex));
  const color=new THREE.Color();
  function refresh(){
    const geometry=top.geometry,pos=geometry.attributes.position,colors=geometry.attributes.color;
    min=Infinity;max=-Infinity;
    for(const height of heights){min=Math.min(min,height);max=Math.max(max,height)}
    let range=max-min||1;
    for(let idx=0;idx<heights.length;idx++){
      pos.setY(idx,heights[idx]);const fraction=Math.min(1,(heights[idx]-min)/range),index=fraction*(palette.length-1),lower=Math.floor(index);
      color.copy(palette[lower]).lerp(palette[Math.min(lower+1,palette.length-1)],index-lower);colors.setXYZ(idx,color.r,color.g,color.b);
    }
    pos.needsUpdate=colors.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
    const size=config.size*1000,bottom=min-size*.036;grid.position.y=bottom-2;shadow.position.y=bottom-1;shadow.scale.setScalar(size*1.75);
    uniforms.interval.value=range/42;uniforms.base.value=min;
    const count=config.resolution,edge=[];
    for(let idx=0;idx<count-1;idx++)edge.push(idx);
    for(let idx=0;idx<count-1;idx++)edge.push(idx*count+count-1);
    for(let idx=count-1;idx>0;idx--)edge.push((count-1)*count+idx);
    for(let idx=count-1;idx>0;idx--)edge.push(idx*count);
    const positions=[],shades=[],indices=[];
    for(const idx of edge){
      for(const [height,shade] of [[bottom,'#5b614b'],[bottom+size*.011,'#787b5c'],[bottom+size*.013,'#9d9c7b'],[heights[idx]-2,'#9b9a75'],[heights[idx],'#6d805b']]){
        positions.push(pos.getX(idx),height,pos.getZ(idx));color.set(shade);shades.push(color.r,color.g,color.b);
      }
    }
    for(let idx=0;idx<edge.length;idx++)for(let band=0;band<4;band++){const curr=idx*5+band,next=((idx+1)%edge.length)*5+band;indices.push(curr,curr+1,next,next,curr+1,next+1)}
    const sides=new THREE.BufferGeometry();sides.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));sides.setAttribute('color',new THREE.Float32BufferAttribute(shades,3));sides.setIndex(indices);sides.computeVertexNormals();wall.geometry.dispose();wall.geometry=sides;
    render();
  }
  function replace(next,values){
    const geometry=new THREE.PlaneGeometry(next.size*1000,next.size*1000,next.resolution-1,next.resolution-1);geometry.rotateX(-Math.PI/2);
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(values.length*3),3));top.geometry.dispose();top.geometry=geometry;config=next;heights=values;refresh();
  }
  function render(){
    const perPixel=(camera.right-camera.left)/(camera.zoom*Math.max(1,canvas.clientWidth));
    if(perPixel>0){const unit=10**Math.floor(Math.log10(65*perPixel)),length=unit*(65*perPixel/unit>=5?5:65*perPixel/unit>=2?2:1);document.querySelector('.scale span').style.width=`${length/perPixel}px`;document.getElementById('scaleText').textContent=length>=1000?`${length/1000} km`:`${length} m`}
    renderer.render(scene,camera);
  }
  function resize(){const width=canvas.clientWidth,height=canvas.clientHeight,aspect=width/height,span=Math.max(4470,8000/aspect);camera.left=-span*aspect/2;camera.right=-camera.left;camera.top=span/2;camera.bottom=-camera.top;camera.updateProjectionMatrix();renderer.setSize(width,height,false);render()}
  new ResizeObserver(resize).observe(canvas.parentNode);controls.addEventListener('change',render);
  const raycaster=new THREE.Raycaster();
  return {replace,refresh,render,controls,grid,range:()=>[min,max],pick(event){const box=canvas.getBoundingClientRect();raycaster.setFromCamera({x:(event.clientX-box.left)/box.width*2-1,y:1-(event.clientY-box.top)/box.height*2},camera);return raycaster.intersectObject(top)[0]?.point}};
}
