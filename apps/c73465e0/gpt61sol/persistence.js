import * as THREE from 'three';

export const STORAGE_KEY = 'vibe-draw.world.v1';
const geometries = {
  BoxGeometry: ['width','height','depth','widthSegments','heightSegments','depthSegments'],
  SphereGeometry: ['radius','widthSegments','heightSegments','phiStart','phiLength','thetaStart','thetaLength'],
  CylinderGeometry: ['radiusTop','radiusBottom','height','radialSegments','heightSegments','openEnded','thetaStart','thetaLength'],
  ConeGeometry: ['radius','height','radialSegments','heightSegments','openEnded','thetaStart','thetaLength'],
  TorusGeometry: ['radius','tube','radialSegments','tubularSegments','arc'],
  PlaneGeometry: ['width','height','widthSegments','heightSegments'],
  CircleGeometry: ['radius','segments','thetaStart','thetaLength'],
  DodecahedronGeometry: ['radius','detail'], IcosahedronGeometry: ['radius','detail'],
  OctahedronGeometry: ['radius','detail'], TetrahedronGeometry: ['radius','detail']
};
const materials = ['MeshStandardMaterial','MeshPhysicalMaterial','MeshBasicMaterial','MeshPhongMaterial','MeshLambertMaterial','MeshNormalMaterial'];
const fields = ['opacity','transparent','alphaTest','side','depthTest','depthWrite','wireframe','visible','roughness','metalness','emissiveIntensity','shininess','flatShading','vertexColors','toneMapped','blending','premultipliedAlpha','dithering','colorWrite','polygonOffset','polygonOffsetFactor','polygonOffsetUnits','reflectivity','refractionRatio','clearcoat','clearcoatRoughness','ior','transmission','thickness','attenuationDistance','specularIntensity','sheen','sheenRoughness','iridescence','iridescenceIOR'];
const colors = ['color','emissive','specular','attenuationColor','specularColor','sheenColor'];
function assert(ok, message) { if (!ok) throw new Error(message); }
function jsonSafe(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') { assert(Number.isFinite(value), 'Non-finite data'); return value; }
  assert(typeof value === 'object' && !seen.has(value), 'userData must be JSON-safe (no cycles or functions)');
  assert(Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null, 'userData must contain plain JSON values');
  seen.add(value);
  const result = Array.isArray(value) ? value.map(v => jsonSafe(v, seen)) : Object.fromEntries(Object.entries(value).map(([k,v]) => [k,jsonSafe(v, seen)]));
  seen.delete(value); return result;
}
function materialData(m) {
  assert(materials.includes(m.type) && m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile, `Unsupported material: ${m.type}`);
  for (const [k,v] of Object.entries(m)) assert(!v?.isTexture, `Unsupported texture: ${k}`);
  const properties = {};
  for (const key of fields) if (key in m) {
    // Three.js uses Infinity as the default attenuation distance.
    if (key === 'attenuationDistance' && m[key] === Infinity) continue;
    properties[key] = jsonSafe(m[key]);
  }
  for (const key of colors) if (m[key]?.isColor) properties[key] = m[key].toArray();
  return {type:m.type, id:m.uuid, name:m.name, userData:jsonSafe(m.userData), properties};
}
export function serializeWorld(roots) {
  const ids = new Set();
  function node(o) {
    assert(['Mesh','Group','Object3D'].includes(o.type) && !o.isInstancedMesh && !o.isSkinnedMesh, `Unsupported object: ${o.type}`);
    assert(!ids.has(o.uuid), 'Duplicate object ID'); ids.add(o.uuid);
    assert(o.matrixAutoUpdate && !o.animations.length, 'Unsupported custom matrix or animation');
    const data = {id:o.uuid,type:o.type,name:o.name,userData:jsonSafe(o.userData),position:o.position.toArray(),quaternion:o.quaternion.toArray(),scale:o.scale.toArray(),visible:o.visible,castShadow:o.castShadow,receiveShadow:o.receiveShadow,renderOrder:o.renderOrder,children:o.children.map(node)};
    if (o.isMesh) {
      assert(geometries[o.geometry.type] && o.geometry.parameters, `Unsupported geometry: ${o.geometry.type}`);
      assert(!Object.keys(o.geometry.morphAttributes).length, 'Unsupported morph geometry');
      data.geometry = {type:o.geometry.type,id:o.geometry.uuid,parameters:jsonSafe(o.geometry.parameters)};
      data.material = Array.isArray(o.material) ? o.material.map(materialData) : materialData(o.material);
    }
    return jsonSafe(data);
  }
  return {version:1,savedAt:new Date().toISOString(),objects:roots.map(node)};
}
export function deserializeWorld(snapshot) {
  assert(snapshot && snapshot.version === 1 && Array.isArray(snapshot.objects), 'Invalid snapshot format or version');
  assert(snapshot.objects.length <= 1000, 'Snapshot is too large');
  const ids = new Set(); let count = 0;
  const vector = (a,n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
  function validate(d,depth=0) {
    assert(d && depth < 64 && ++count <= 5000, 'Invalid or oversized hierarchy');
    assert(typeof d.id === 'string' && d.id.length > 0 && !ids.has(d.id), 'Invalid or duplicate ID'); ids.add(d.id);
    assert(['Mesh','Group','Object3D'].includes(d.type) && typeof d.name === 'string', 'Unsupported object type or name');
    assert(vector(d.position,3) && vector(d.scale,3) && vector(d.quaternion,4) && Math.abs(Math.hypot(...d.quaternion)-1)<0.001, 'Invalid transform');
    assert(typeof d.visible === 'boolean' && typeof d.castShadow === 'boolean' && typeof d.receiveShadow === 'boolean' && Number.isFinite(d.renderOrder), 'Invalid object properties');
    assert(d.userData && !Array.isArray(d.userData) && typeof d.userData === 'object', 'Invalid userData'); jsonSafe(d.userData);
    assert(Array.isArray(d.children), 'Invalid children');
    if (d.type === 'Mesh') {
      const g=d.geometry;
      assert(g && geometries[g.type] && typeof g.id === 'string' && g.parameters && typeof g.parameters === 'object', 'Unsupported geometry');
      for (const key of geometries[g.type]) {
        const v=g.parameters[key];
        assert(key==='openEnded' ? typeof v==='boolean' : Number.isFinite(v), 'Invalid geometry parameters');
        if (/Segments|segments|detail/.test(key)) assert(Number.isInteger(v) && v>=0 && v<=256 && (key!=='detail'||v<=5), 'Invalid geometry resolution');
      }
      const list=Array.isArray(d.material)?d.material:[d.material];
      assert(list.length>0 && list.length<=32,'Invalid materials');
      for (const m of list) {
        assert(m && materials.includes(m.type) && typeof m.id==='string' && typeof m.name==='string' && m.properties && typeof m.properties==='object', 'Unsupported material');
        jsonSafe(m.userData);
        const defaults=new THREE[m.type]();
        for (const [key,v] of Object.entries(m.properties)) {
          assert(fields.includes(key)||colors.includes(key),'Unsupported material property');
          assert(colors.includes(key)?vector(v,3):typeof v===typeof defaults[key] && (typeof v==='boolean'||Number.isFinite(v)), 'Invalid material property');
        }
        defaults.dispose();
      }
    }
    d.children.forEach(child=>validate(child,depth+1));
  }
  snapshot.objects.forEach(d=>validate(d));
  function material(d) {
    const m=new THREE[d.type](); m.uuid=d.id; m.name=d.name; m.userData=jsonSafe(d.userData);
    for (const [k,v] of Object.entries(d.properties)) { if(colors.includes(k)) m[k].fromArray(v); else m[k]=v; }
    return m;
  }
  function build(d) {
    let o;
    if(d.type==='Mesh') {
      const g=new THREE[d.geometry.type](...geometries[d.geometry.type].map(k=>d.geometry.parameters[k])); g.uuid=d.geometry.id;
      o=new THREE.Mesh(g,Array.isArray(d.material)?d.material.map(material):material(d.material));
    } else o=new THREE[d.type]();
    o.uuid=d.id;o.name=d.name;o.userData=jsonSafe(d.userData);o.position.fromArray(d.position);o.quaternion.fromArray(d.quaternion);o.scale.fromArray(d.scale);
    for(const k of ['visible','castShadow','receiveShadow','renderOrder'])o[k]=d[k];
    d.children.forEach(c=>o.add(build(c)));return o;
  }
  return snapshot.objects.map(build);
}
