import * as THREE from 'three';
import { SoftBox } from './campsite.js';

export const storageKey='vibe-draw.world.v1';
const geometryFields={BoxGeometry:'width height depth widthSegments heightSegments depthSegments',SoftBox:'width height depth segments radius',SphereGeometry:'radius widthSegments heightSegments phiStart phiLength thetaStart thetaLength',CylinderGeometry:'radiusTop radiusBottom height radialSegments heightSegments openEnded thetaStart thetaLength',ConeGeometry:'radius height radialSegments heightSegments openEnded thetaStart thetaLength',TorusGeometry:'radius tube radialSegments tubularSegments arc',PlaneGeometry:'width height widthSegments heightSegments',CircleGeometry:'radius segments thetaStart thetaLength',RingGeometry:'innerRadius outerRadius thetaSegments phiSegments thetaStart thetaLength',CapsuleGeometry:'radius length capSegments radialSegments',TorusKnotGeometry:'radius tube tubularSegments radialSegments p q',...Object.fromEntries(['Icosahedron','Octahedron','Tetrahedron','Dodecahedron'].map(name=>[name+'Geometry','radius detail']))};
const materialTypes=['MeshStandardMaterial','MeshBasicMaterial','MeshLambertMaterial','MeshPhongMaterial'];
const materialDefaults=new Map(materialTypes.map(type=>[type,new THREE[type]()]));
const excluded=new Set(['uuid','version','type','userData','defines','_alphaTest']);
const plain=value=>value!==null&&typeof value==='object'&&[null,Object.prototype].includes(Object.getPrototypeOf(value));
const finite=Number.isFinite;
const requireValue=(valid,reason)=>{if(!valid)throw Error(reason);};
const vector=(value,length)=>Array.isArray(value)&&value.length===length&&value.every(finite);
function jsonData(value,depth=0,seen=new Set()){
  if(value===null||['string','boolean'].includes(typeof value)||finite(value))return value;
  requireValue(depth<48&&(Array.isArray(value)||plain(value))&&!seen.has(value),'Unsupported userData');seen.add(value);
  const result=Array.isArray(value)?value.map(item=>jsonData(item,depth+1,seen)):Object.fromEntries(Object.entries(value).map(([key,item])=>[key,jsonData(item,depth+1,seen)]));seen.delete(value);return result;
}
function geomArgs(type,params){
  requireValue(typeof type==='string'&&Object.hasOwn(geometryFields,type)&&plain(params),'Unsupported geometry');
  requireValue(Object.keys(params).length===geometryFields[type].split(' ').length,'Unexpected geometry parameters');
  return geometryFields[type].split(' ').map(key=>{const val=params[key];requireValue(key==='openEnded'?typeof val==='boolean':finite(val)&&Math.abs(val)<=100000,'Invalid geometry parameters');if(/segments/i.test(key))requireValue(Number.isInteger(val)&&val>=1&&val<=(type==='SoftBox'?6:128),'Invalid segment count');if(key==='detail')requireValue(Number.isInteger(val)&&val>=0&&val<=5,'Invalid detail');return val;});
}
const geometryClass=type=>type==='SoftBox'?SoftBox:THREE[type];
function packGeometry(geom){
  const args=geomArgs(geom?.type,geom?.parameters),Geometry=geometryClass(geom.type);
  requireValue(geom.constructor===Geometry,'Unsupported geometry');
  const original=new Geometry(...args);
  try{
    const sameAttribute=(actual,expected)=>actual&&actual.itemSize===expected.itemSize&&actual.normalized===expected.normalized&&actual.array?.length===expected.array.length&&expected.array.every((value,index)=>actual.array[index]===value);
    const keys=Object.keys(original.attributes);
    requireValue(keys.length===Object.keys(geom.attributes).length&&keys.every(key=>sameAttribute(geom.attributes[key],original.attributes[key]))&&(original.index?sameAttribute(geom.index,original.index):!geom.index)&&JSON.stringify(original.groups)===JSON.stringify(geom.groups)&&!Object.keys(geom.morphAttributes).length&&geom.drawRange.start===0&&geom.drawRange.count===Infinity,'Unsupported edited geometry');
  }finally{original.dispose();}
  return {type:geom.type,parameters:{...geom.parameters}};
}
function packMaterial(mat){
  const base=materialDefaults.get(mat?.type);requireValue(base&&mat.constructor===base.constructor&&!Object.hasOwn(mat,'onBeforeCompile'),'Unsupported material');
  const properties={alphaTest:mat.alphaTest};
  for(const key of Object.keys(base)){
    if(excluded.has(key)||key.startsWith('is'))continue;const value=mat[key];
    if(base[key]?.isColor||base[key]?.isVector2||base[key]?.isEuler)properties[key]=value.toArray();
    else if(['string','number','boolean'].includes(typeof base[key]))properties[key]=value;
    else requireValue(value===base[key],`Unsupported material property: ${key}`);
  }
  return {type:mat.type,userData:jsonData(mat.userData),properties};
}
function unpackMaterial(data){
  const base=materialDefaults.get(data?.type);requireValue(base&&plain(data.properties)&&plain(data.userData),'Invalid material');const mat=new base.constructor();
  const schema=packMaterial(base).properties;
  for(const [key,expected] of Object.entries(schema)){
    const val=data.properties[key];if(Array.isArray(expected)){requireValue(vector(val,expected.length),'Invalid material vector');mat[key].fromArray(val);}else{requireValue(typeof val===typeof expected&&(typeof val!=='number'||finite(val)),'Invalid material property');mat[key]=val;}
  }
  requireValue(Object.keys(schema).length===Object.keys(data.properties).length,'Unexpected material property');mat.userData=jsonData(data.userData);return mat;
}
function packNode(obj,depth){
  requireValue(depth<64&&['Mesh','Group','Object3D'].includes(obj.type)&&obj.constructor===THREE[obj.type]&&obj.matrixAutoUpdate&&!obj.animations.length,`Unsupported object: ${obj.name||obj.type}`);
  const node={id:obj.uuid,type:obj.type,name:obj.name,userData:jsonData(obj.userData),position:obj.position.toArray(),rotation:obj.rotation.toArray(),scale:obj.scale.toArray(),visible:obj.visible,castShadow:obj.castShadow,receiveShadow:obj.receiveShadow,children:obj.children.map(child=>packNode(child,depth+1))};
  if(obj.isMesh){node.geometry=packGeometry(obj.geometry);node.material=Array.isArray(obj.material)?obj.material.map(packMaterial):packMaterial(obj.material);}
  return node;
}
export function serialize(roots){const text=JSON.stringify({version:1,objects:roots.map(root=>packNode(root,0))});const checked=deserialize(text);dispose(checked);return text;}
export function deserialize(text){
  requireValue(typeof text==='string'&&text.length<=5_000_000,'Invalid snapshot size');const data=JSON.parse(text);requireValue(plain(data)&&data.version===1&&Array.isArray(data.objects),'Invalid world snapshot');const ids=new Set();let vertices=0;
  function build(node,depth){
    requireValue(depth<64&&ids.size<5000&&plain(node)&&typeof node.id==='string'&&node.id.length>0&&!ids.has(node.id)&&['Mesh','Group','Object3D'].includes(node.type)&&typeof node.name==='string'&&plain(node.userData)&&Array.isArray(node.children),'Invalid object record');ids.add(node.id);
    requireValue(vector(node.position,3)&&vector(node.scale,3)&&Array.isArray(node.rotation)&&node.rotation.length===4&&node.rotation.slice(0,3).every(finite)&&['XYZ','YXZ','ZXY','ZYX','YZX','XZY'].includes(node.rotation[3]),'Invalid transform');
    requireValue(['visible','castShadow','receiveShadow'].every(key=>typeof node[key]==='boolean'),'Invalid object flags');let obj;
    if(node.type==='Mesh'){
      const args=geomArgs(node.geometry?.type,node.geometry?.parameters);const materials=node.material;
      requireValue(!Array.isArray(materials)||(materials.length>0&&materials.length<=64),'Invalid material list');const mat=Array.isArray(materials)?materials.map(unpackMaterial):unpackMaterial(materials);const geom=new (geometryClass(node.geometry.type))(...args);vertices+=geom.attributes.position.count;requireValue(vertices<2e6,'World exceeds geometry limit');obj=new THREE.Mesh(geom,mat);
    }else{requireValue(!Object.hasOwn(node,'geometry')&&!Object.hasOwn(node,'material'),'Unexpected mesh data');obj=new THREE[node.type]();}
    obj.uuid=node.id;obj.name=node.name;obj.userData=jsonData(node.userData);obj.position.fromArray(node.position);obj.rotation.fromArray(node.rotation);obj.scale.fromArray(node.scale);for(const key of ['visible','castShadow','receiveShadow'])obj[key]=node[key];for(const child of node.children)obj.add(build(child,depth+1));return obj;
  }
  return data.objects.map(root=>build(root,0));
}
export function dispose(roots){for(const root of roots)root.traverse(obj=>{obj.geometry?.dispose();if(obj.material)for(const mat of [].concat(obj.material))mat.dispose();});}
