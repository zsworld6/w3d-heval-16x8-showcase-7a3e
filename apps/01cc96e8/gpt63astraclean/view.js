import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const canvas = document.querySelector('#canvas')
const renderer = new THREE.WebGLRenderer({canvas,alpha:true,antialias:true})
renderer.setPixelRatio(Math.min(2,devicePixelRatio))
const scene = new THREE.Scene()
const camera = new THREE.OrthographicCamera(-1,1,1,-1,1,200000)
export const controls = new OrbitControls(camera,canvas)
controls.maxPolarAngle = Math.PI*.48
controls.minZoom = .2
controls.maxZoom = 30
export const grid = new THREE.GridHelper(120000,300,0xaabaca,0xaabaca)
grid.material.transparent = true
grid.material.opacity = .115
const material = new THREE.ShaderMaterial({
  uniforms:{minimum:{value:0},span:{value:1},cursor:{value:new THREE.Vector3(0,0,-1)}},
  vertexShader:`
    varying vec3 pos, norm;
    varying float shade;
    attribute float shadowFactor;
    void main(){
      pos=position;
      norm=normal;
      shade=shadowFactor;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader:`
    varying vec3 pos, norm;
    varying float shade;
    uniform float minimum, span;
    uniform vec3 cursor;
    float grain(vec2 coord){
      vec3 seed=fract(coord.xyx*.1031);
      seed+=dot(seed,seed.yzx+33.33);
      return fract((seed.x+seed.y)*seed.z);
    }
    void main(){
      vec3 face=normalize(cross(dFdx(pos),dFdy(pos)));
      vec3 slope=normalize(mix(norm,face,.33));
      vec2 uv=pos.xz+pos.y*.34;
      float grit=grain(floor(uv*.18))*.6+grain(floor(uv*.064))*.4-.5;
      float height=(pos.y-minimum)/span+grit*.115;
      vec3 grass=mix(vec3(.18,.34,.23),vec3(.69,.73,.36),smoothstep(.0,.42,height));
      vec3 stone=mix(vec3(.34,.32,.30),vec3(.71,.68,.61),slope.y);
      vec3 base=mix(grass,stone,smoothstep(.42,.63,height+.52*(1.-slope.y)));
      base=mix(base,vec3(.98,.99,1.),smoothstep(.57,.71,height-.21*(1.-slope.y)));
      float sun=max(0.,dot(slope,normalize(vec3(-.84,.77,.32))))*shade;
      vec3 light=vec3(.37,.45,.57)*(.58+.42*slope.y)+vec3(.84,.76,.62)*sun;
      vec3 color=base*light*(1.+grit*.36);
      if(cursor.z>0.){
        float dist=length(pos.xz-cursor.xy);
        color=mix(color,vec3(1.,.51,.18),dist<cursor.z?.23:0.);
        if(abs(dist-cursor.z)<fwidth(dist)*1.25) color=vec3(1.,.74,.4);
      }
      gl_FragColor=vec4(color,1.);
    }`
})
const terrain = new THREE.Mesh(new THREE.BufferGeometry(),material)
const sides = new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({side:THREE.DoubleSide,vertexColors:true}))
const groundShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.6,1.6),new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,
  vertexShader:`
    varying vec2 offset;
    void main(){
      offset=position.xy;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader:`
    varying vec2 offset;
    void main(){
      float dist=length(max(abs(offset)-.46,0.));
      gl_FragColor=vec4(.02,.03,.05,.64*exp(-dist*14.));
    }`
}))
groundShadow.rotation.x=-Math.PI/2
groundShadow.renderOrder=1
scene.add(terrain,sides,grid,groundShadow)
const compass = document.querySelector('#compass')
export function draw() {
  compass.style.transform=`rotate(${-controls.getAzimuthalAngle()}rad)`
  renderer.render(scene,camera)
}
controls.addEventListener('change',draw)
let width = 5000
function resize() {
  const aspect = canvas.clientWidth/canvas.clientHeight
  const half = width*Math.max(.756,.54*aspect)
  Object.assign(camera,{left:-half,right:half,top:half/aspect,bottom:-half/aspect})
  camera.updateProjectionMatrix()
  renderer.setSize(canvas.clientWidth,canvas.clientHeight,false)
  draw()
}
new ResizeObserver(resize).observe(canvas)
export function fit(size) {
  width = size*1000
  controls.target.set(0,width*.065,0)
  camera.position.set(10500,15100,19600).add(controls.target)
  camera.zoom=1
  controls.update()
  resize()
}
export function zoom(factor) {
  camera.zoom=THREE.MathUtils.clamp(camera.zoom*factor,controls.minZoom,controls.maxZoom)
  camera.updateProjectionMatrix()
  draw()
}

const map = document.querySelector('#map')
const context = map.getContext('2d')
let edgeIndices = []
let geometrySize
function rebuild(size,count) {
  const segments = count-1
  const geometry = new THREE.PlaneGeometry(size,size,segments,segments)
  geometry.rotateX(-Math.PI/2)
  geometry.setAttribute('shadowFactor',new THREE.BufferAttribute(new Float32Array(count**2),1))
  const edges = new THREE.BufferGeometry()
  edgeIndices=[]
  for (let step=0;step<segments;step++) edgeIndices.push(step)
  for (let step=0;step<segments;step++) edgeIndices.push(segments+step*count)
  for (let step=0;step<segments;step++) edgeIndices.push(count**2-1-step)
  for (let step=0;step<segments;step++) edgeIndices.push((segments-step)*count)
  const triangles=[]
  const colors=[]
  for (let step=0;step<edgeIndices.length;step++) {
    const top=step*2, next=(top+2)%(edgeIndices.length*2)
    triangles.push(top,next,top+1,next,next+1,top+1)
    colors.push(.071,.058,.044,.014,.013,.016)
  }
  edges.setIndex(triangles)
  edges.setAttribute('position',new THREE.BufferAttribute(new Float32Array(colors.length),3))
  edges.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  terrain.geometry.dispose()
  sides.geometry.dispose()
  terrain.geometry=geometry
  sides.geometry=edges
  geometrySize=size
  map.width=map.height=count
}

export function refresh({config,heightData,gridVisible}) {
  const count=config.resolution, size=config.size*1000
  if (geometrySize!==size || map.width!==count) rebuild(size,count)
  const geometry=terrain.geometry
  const {position,shadowFactor}=geometry.attributes
  let low=Infinity, high=-Infinity
  for (let index=0;index<heightData.length;index++) {
    const height=heightData[index]
    low=Math.min(low,height)
    high=Math.max(high,height)
    position.setY(index,height)
  }
  const span=high-low || 1
  material.uniforms.minimum.value=low
  material.uniforms.span.value=span
  const pixels=context.createImageData(count,count)
  for (let index=0;index<heightData.length;index++) {
    const value=255*(heightData[index]-low)/span
    pixels.data.fill(value,index*4,index*4+3)
    pixels.data[index*4+3]=255
    let shadow=1
    for (let step=2;step<=index%count;step=Math.ceil(step*1.35)) {
      const neighbor=index-step+Math.round(step*.38)*count
      if (neighbor>=heightData.length) break
      const slope=(heightData[neighbor]-heightData[index])*(count-1)/(step*size)
      shadow=Math.min(shadow,Math.max(.07,1-(slope-.79)*3))
    }
    shadowFactor.setX(index,shadow)
  }
  context.putImageData(pixels,0,0)
  position.needsUpdate=shadowFactor.needsUpdate=true
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  grid.visible=gridVisible
  grid.position.y=low-size*.035
  groundShadow.position.set(size*.028,grid.position.y,-size*.012)
  groundShadow.scale.setScalar(size)
  const edge=sides.geometry.attributes.position
  edgeIndices.forEach((index,step)=>{
    edge.copyAt(step*2,position,index)
    edge.setXYZ(step*2+1,position.getX(index),grid.position.y,position.getZ(index))
  })
  edge.needsUpdate=true
  sides.geometry.computeBoundingSphere()
  draw()
}

const ray = new THREE.Raycaster()
export function hit(event,radius) {
  const bounds=canvas.getBoundingClientRect()
  ray.setFromCamera({x:(event.clientX-bounds.left)/bounds.width*2-1,y:1-(event.clientY-bounds.top)/bounds.height*2},camera)
  const point=ray.intersectObject(terrain)[0]?.point
  if (point) material.uniforms.cursor.value.set(point.x,point.z,radius)
  else clearCursor()
  draw()
  return point
}
export function clearCursor() {
  material.uniforms.cursor.value.z=-1
  draw()
}
