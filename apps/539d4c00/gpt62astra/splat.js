import * as THREE from 'three';

export function loadSplat(buffer,camera,canvas){
  if(!buffer.byteLength||buffer.byteLength%32)throw Error('Invalid splat record length.');
  const count=buffer.byteLength/32, bytes=new Uint8Array(buffer), values=new Float32Array(buffer);
  const centers=new Float32Array(count*3),scales=new Float32Array(count*3),colors=new Uint8Array(count*4),rotations=new Float32Array(count*4);
  for(let index=0;index<count;index++){
    centers.set(values.subarray(index*8,index*8+3),index*3);scales.set(values.subarray(index*8+3,index*8+6),index*3);
    colors.set(bytes.subarray(index*32+24,index*32+28),index*4);
    for(let axis=0;axis<4;axis++)rotations[index*4+axis]=(bytes[index*32+28+(axis+1)%4]-128)/128;
  }
  const geometry=new THREE.InstancedBufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));geometry.setIndex([0,1,2,0,2,3]);geometry.instanceCount=count;
  const fields=[['center',centers,3,false],['sigma',scales,3,false],['shade',colors,4,true],['quat',rotations,4,false]];
  for(const [name,data,size,normalized] of fields)geometry.setAttribute(name,new THREE.InstancedBufferAttribute(data.slice(),size,normalized));
  geometry.boundingBox=new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(centers,3));geometry.boundingSphere=geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms:{resolution:{value:new THREE.Vector2()}},vertexShader:`
  attribute vec3 center,sigma; attribute vec4 shade,quat; uniform vec2 resolution; varying vec2 local; varying vec4 tint;
  vec3 rotateAxis(vec3 axis,vec4 rot){return axis+2.*cross(rot.xyz,cross(rot.xyz,axis)+rot.w*axis);}
  void main(){vec4 view=modelViewMatrix*vec4(center,1.);vec4 clip=projectionMatrix*view;vec4 rot=normalize(quat);float depth=max(.01,-view.z);vec2 focal=vec2(projectionMatrix[0][0],projectionMatrix[1][1])*resolution*.5;
  vec3 cov=vec3(.3,0.,.3); for(int index=0;index<3;index++){vec3 axis=vec3(0.);axis[index]=sigma[index];vec3 delta=mat3(modelViewMatrix)*rotateAxis(axis,rot);vec2 proj=focal*(delta.xy/depth+view.xy*delta.z/(depth*depth));cov+=vec3(proj.x*proj.x,proj.x*proj.y,proj.y*proj.y);}
  float mid=.5*(cov.x+cov.z), gap=length(vec2(.5*(cov.x-cov.z),cov.y));vec2 dir=abs(cov.y)>.00001?normalize(vec2(cov.y,mid+gap-cov.x)):(cov.x>=cov.z?vec2(1.,0.):vec2(0.,1.));vec2 offset=dir*sqrt(mid+gap)*position.x+vec2(-dir.y,dir.x)*sqrt(max(.01,mid-gap))*position.y;
  clip.xy+=6.*offset/resolution*clip.w;gl_Position=clip;local=3.*position.xy;tint=shade;}`,
  fragmentShader:`varying vec2 local; varying vec4 tint; void main(){float alpha=tint.a*exp(-.5*dot(local,local));if(alpha<.004)discard;gl_FragColor=vec4(tint.rgb,alpha);}`});
  const mesh=new THREE.Mesh(geometry,material),indices=Uint32Array.from({length:count},(_,index)=>index),depths=new Float32Array(count),last=new THREE.Vector3(Infinity,0,0);
  mesh.onBeforeRender=()=>{material.uniforms.resolution.value.set(canvas.width,canvas.height);const matrix=new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld).elements,direction=new THREE.Vector3(matrix[2],matrix[6],matrix[10]);if(last.distanceToSquared(direction)<.0001)return;last.copy(direction);for(let index=0;index<count;index++)depths[index]=direction.x*centers[index*3]+direction.y*centers[index*3+1]+direction.z*centers[index*3+2];indices.sort((first,second)=>depths[first]-depths[second]);for(const [name,data,size] of fields){const attribute=geometry.attributes[name];for(let index=0;index<count;index++)for(let axis=0;axis<size;axis++)attribute.array[index*size+axis]=data[indices[index]*size+axis];attribute.needsUpdate=true}};
  return mesh;
}
