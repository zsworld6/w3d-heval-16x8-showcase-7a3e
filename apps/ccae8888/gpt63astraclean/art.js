import * as THREE from 'three'

const {sin, cos, PI} = Math
const vector = THREE.Vector3

class Orbit extends THREE.Curve {
  constructor(kind) {
    super()
    this.kind = kind
    this.arcLengthDivisions = 900
  }

  getPoint(progress) {
    const angle = progress * PI * 2
    const point = new vector(cos(angle),sin(angle),0)
    switch (this.kind) {
      case 0: return new vector(sin(angle)+2*sin(2*angle),cos(angle)-2*cos(2*angle),-1.28*sin(3*angle))
      case 1: return point.multiplyScalar(2.42).setZ(1.62*sin(angle*3))
      case 2: return new vector(2.76*sin(angle),1.85*sin(angle*2),1.6*cos(angle))
      case 3: return point.multiplyScalar(2.3+.64*sin(6*angle)).setZ(cos(6*angle))
      case 4: return point.multiplyScalar(2.5).setZ(1.8*cos(2*angle))
      default: return new vector(2.8*sin(2*angle),2.7*sin(3*angle),1.45*cos(angle))
    }
  }
}

function tube(kind, ribs, radius) {
  const path = new Orbit(kind)
  const rings = ribs ? ribs*10 : 360
  const sides = 64
  const geometry = new THREE.TubeGeometry(path,rings,radius,sides,true)
  const {position, normal} = geometry.attributes
  const samples = path.getSpacedPoints(90)
  const ambient = [], tangents = [], profiles = []
  const radial = new vector(), vertex = new vector(), delta = new vector()
  for(let ring=0;ring<=rings;ring++) {
    const tangent = geometry.tangents[ring]
    const phase = ring*PI/5
    const ridge = ribs ? (.5+.5*cos(phase))**.45 : 1
    for(let side=0;side<=sides;side++) {
      const index = ring*(sides+1)+side
      radial.fromBufferAttribute(normal,index)
      vertex.fromBufferAttribute(position,index).addScaledVector(radial,(ridge-1)*.119)
      position.setXYZ(index,vertex.x,vertex.y,vertex.z)
      let shade = 0
      for(const sample of samples) {
        delta.subVectors(sample, vertex)
        const facing = delta.dot(radial)+.48
        if(facing>0) shade += facing/(.4+delta.lengthSq())**2
      }
      ambient.push(Math.exp(-shade*1.03))
      tangents.push(tangent.x,tangent.y,tangent.z)
      profiles.push(ridge,ribs ? sin(phase)/(.32+ridge) : 0)
    }
  }
  geometry.setAttribute('ambient',new THREE.Float32BufferAttribute(ambient,1))
  geometry.setAttribute('tangentDir',new THREE.Float32BufferAttribute(tangents,3))
  geometry.setAttribute('profile',new THREE.Float32BufferAttribute(profiles,2))
  return geometry
}

const vertexShader = `
  attribute float ambient;
  attribute vec2 profile;
  attribute vec3 tangentDir;
  varying vec3 radial, axis, surface;
  void main(){
    radial = normalMatrix * normal;
    axis = normalMatrix * tangentDir;
    surface = vec3(profile,ambient);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }`

const fragmentShader = `
  varying vec3 radial, axis, surface;
  uniform vec3 tint;
  uniform float metal;
  float light(vec3 normal, vec3 source, float gloss){
    return pow(max(0.,dot(normal,normalize(source))),gloss);
  }
  void main(){
    vec3 base=normalize(radial);
    vec3 detail=normalize(base+axis*surface.y*1.25);
    vec3 ray=reflect(vec3(0,0,-1),detail);
    vec3 color;
    if(metal>0.){
      float height=ray.y+.18*ray.x+.14*sin(4.*ray.x+ray.z);
      color=mix(vec3(.055,.067,.105),vec3(.69,.75,.86),smoothstep(-.2,.43,height));
      color=mix(color,vec3(.94,.97,1.),smoothstep(-.19,-.16,-height)*smoothstep(.2,.62,-height));
      color+=.43*smoothstep(.15,.55,height);
      color*=1.-.94*smoothstep(.65,.71,ray.x)*smoothstep(-.35,.04,height);
      color*=1.-.85*smoothstep(.6,.65,-ray.x)*smoothstep(.05,.4,height);
      color+=vec3(.72)*smoothstep(.94,.98,dot(ray,normalize(vec3(-.8,.7,.5))));
      color=mix(color,vec3(.06,.13,.95),.83*light(ray,vec3(.74,-.45,-.5),4.));
      color*=.44+.56*smoothstep(0.,.26,base.z);
      color+=.43*pow(1.-abs(base.z),8.);
      color*=tint;
    }else{
      vec3 key=vec3(-.48,.78,.54);
      float diffuse=.29+.75*light(base,key,1.)+.26*light(base,vec3(.9,.35,.2),2.);
      float gloss=light(detail,vec3(-.36,.63,.94),32.)+.68*light(detail,vec3(.86,.43,.48),45.)+.44*light(detail,vec3(-.8,-.4,.46),38.);
      float broad=light(base,vec3(-.43,.57,.97),12.)+.56*light(base,vec3(.87,.5,.5),16.);
      color=tint*diffuse*(.72+.32*light(detail,key,1.)+.24*surface.x);
      color+=vec3(.28,.44,.74)*broad*.86+vec3(.64,.79,1.)*gloss*.85;
      color+=tint*.32*pow(1.-abs(base.z),3.);
      color*=vec3(.22,.24,.43)+vec3(.78,.76,.57)*surface.x;
    }
    gl_FragColor=vec4(color*(.13+.87*surface.z),1.);
  }`

function finish(rgb, metal=false) {
  return new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms:{
    tint:{value:new vector(...rgb)},metal:{value:Number(metal)}
  }})
}

const blue = [.045,.185,1.38]
const chrome = [1,1,1]
const designs = [
  [0,146,.933,blue,false,.36],
  [1,0,1.14,chrome,true,-.56],
  [2,104,1.24,blue,false,.89]
]

const gallery = [
  ['Continuum','#dce6ff',designs[0]],
  ['Soft Signal','#ffa2b8',[4,88,1.32,[1.55,.18,.05],false,.75]],
  ['Mercury','#aaaaff',[5,0,.81,chrome,true,.4]],
  ['Bloom','#251338',[3,170,.94,[1.4,.32,.88],false,.74]],
  ['Afterglow','#ff8c43',[2,0,1.25,[1.32,.72,.28],true,.72]],
  ['Phase Shift','#294efa',[1,154,1.08,[.58,1.2,.36],false,-.38]],
  ['Tidal Lock','#eceef6',[0,0,1.07,chrome,true,-.56]]
]

export function artwork(container){
  const cards = gallery.map(([title])=>{
    const image = new Image(720,580)
    image.alt = title
    container.append(image)
    return image
  })
  const observer = new IntersectionObserver(entries=>{
    if(!entries[0].isIntersecting) return
    observer.disconnect()
    const renderer = new THREE.WebGLRenderer({antialias:true})
    renderer.setSize(720,580)
    const camera = new THREE.OrthographicCamera(-5.3,5.3,4.27,-4.27,.1,60)
    camera.position.z = 20
    const scene = new THREE.Scene()
    function render(index){
      const [,background,design] = gallery[index]
      scene.background = new THREE.Color(background)
      const piece = sculpture(design)
      piece.rotation.x = .33
      scene.add(piece)
      renderer.render(scene,camera)
      cards[index].src = renderer.domElement.toDataURL('image/jpeg',.95)
      scene.clear()
      piece.geometry.dispose()
      piece.material.dispose()
      if(index+1<gallery.length) requestAnimationFrame(()=>render(index+1))
      else renderer.dispose()
    }
    render(0)
  },{rootMargin:'140% 0px'})
  observer.observe(container)
  return cards
}

function sculpture([kind,ribs,radius,color,metal,angle]) {
  const mesh = new THREE.Mesh(tube(kind,ribs,radius),finish(color,metal))
  mesh.rotation.z = angle
  return mesh
}

export function hero(canvas, reduced) {
  const renderer = new THREE.WebGLRenderer({canvas,alpha:true,antialias:true})
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-5,5,5,-5,.1,80)
  camera.position.z = 20
  const pieces = [sculpture(designs[0])]
  const pivot = new THREE.Group()
  pivot.add(pieces[0])
  scene.add(pivot)
  const beads = [[-3.15,3.02,.43],[3.82,-.79,.32],[-2.63,-2.62,.65]]
  const sphere = new THREE.SphereGeometry(1,64,48)
  sphere.setAttribute('ambient',new THREE.Float32BufferAttribute(new Array(sphere.attributes.position.count).fill(1),1))
  const silver = finish(chrome,true)
  const satellites = beads.map(([, ,size])=>{
    const bead = new THREE.Mesh(sphere,silver)
    bead.scale.setScalar(size)
    scene.add(bead)
    return bead
  })
  function resize(){
    const {clientWidth:width,clientHeight:height} = canvas
    const unit = Math.min(width/9.3,height/(width===innerWidth?9:10.35))
    camera.right = width/unit/2
    camera.left = -camera.right
    camera.top = height/unit/2
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(1.75,devicePixelRatio))
    renderer.setSize(width,height,false)
  }
  resize()
  new ResizeObserver(resize).observe(canvas)
  let selected = 0, dragX = 0, dragY = 0, pointerX = 0, pointerY = 0
  canvas.onpointerdown = event=>canvas.setPointerCapture(event.pointerId)
  canvas.onpointermove = event=>{
    if(canvas.hasPointerCapture(event.pointerId)){
      dragX += event.movementX*.012
      dragY += event.movementY*.012
    }
    pointerX = event.offsetX/canvas.clientWidth-.5
    pointerY = event.offsetY/canvas.clientHeight-.5
  }
  canvas.onpointerleave = ()=>{pointerX=pointerY=0}
  function frame(now){
    requestAnimationFrame(frame)
    if(scrollY>=canvas.parentElement.parentElement.offsetHeight) return
    const time = reduced ? 0 : now*.001
    pivot.rotation.x += (dragY+pointerY*.5+.11*sin(time*.61)-pivot.rotation.x)*.09
    pivot.rotation.y += (dragX+pointerX*.65+.16*sin(time*.47)-pivot.rotation.y)*.09
    pivot.rotation.z = .085*sin(time*.56)
    pivot.position.set(.16,.18+.08*sin(time*1.3),0)
    satellites.forEach((bead,index)=>{
      const [left,top] = beads[index]
      bead.position.set(left+.105*sin(time+index)+pointerX*.43,top+.16*cos(time+index)-pointerY*.5,5)
    })
    renderer.render(scene,camera)
  }
  frame(0)
  return direction=>{
    selected = (selected+direction+3)%3
    pieces[selected] ??= sculpture(designs[selected])
    pivot.clear().add(pieces[selected])
    dragX = dragY = 0
    pivot.rotation.y = direction*1.4
    return selected
  }
}
