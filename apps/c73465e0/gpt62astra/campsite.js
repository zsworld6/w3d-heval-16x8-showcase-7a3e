import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export class SoftBox extends RoundedBoxGeometry {
  constructor(width,height,depth,segments,radius){super(width,height,depth,segments,radius);this.type='SoftBox';this.parameters={width,height,depth,segments,radius};}
}
export function campsite(){
  const group=(name,icon)=>{const root=new THREE.Group();root.name=name;root.userData={icon,isUserCreated:true,id:root.uuid};return root;};
  const van=group('Camper van','van'),trees=group('Pine grove','tree'),camp=group('Campfire','fire'),land=group('Terrain tile','land');
  const materials=new Map();
  const mesh=(root,name,geom,color,x,y,z)=>{if(!materials.has(color))materials.set(color,new THREE.MeshStandardMaterial({color,roughness:.85}));const obj=new THREE.Mesh(geom,materials.get(color));obj.position.set(x,y,z);obj.name=name;obj.castShadow=obj.receiveShadow=true;root.add(obj);return obj;};
  const box=(root,name,color,x,y,z,w,h,d,r=0)=>mesh(root,name,r?new SoftBox(w,h,d,2,r):new THREE.BoxGeometry(w,h,d),color,x,y,z);
  const cyl=(root,name,color,x,y,z,rt,rb,h,s=12)=>mesh(root,name,new THREE.CylinderGeometry(rt,rb,h,s),color,x,y,z);
  const rock=(root,color,x,y,z,w,h,d)=>{const obj=mesh(root,'Boulder',new THREE.IcosahedronGeometry(1,0),color,x,y,z);obj.scale.set(w,h,d);obj.rotation.y=x*2;return obj;};
  box(land,'Earth','#ad7951',0,-.30,0,7.6,.58,5.4,.24);box(land,'Turf','#adbd78',0,-.02,0,7.64,.22,5.43,.12);
  const bark='#785638',cream='#f8e9c7',orange='#e87d3e',trim='#fff2d4',rubber='#373b37',glass='#547c7c';
  van.position.set(-.8,.1,.62);van.rotation.y=-.06;
  box(van,'Chassis',rubber,0,.44,0,3.48,.32,1.54,.12);
  box(van,'Painted body',orange,0,.98,0,3.65,1.12,1.65,.19);
  box(van,'Cabin',cream,0,1.75,0,3.58,1.10,1.62,.18);
  box(van,'Waistline',trim,0,1.28,0,3.67,.085,1.67,.04);
  box(van,'Roof cap',trim,-.03,2.29,0,3.6,.18,1.72,.09);
  for(const side of [-1,1]){
    for(const [pos,width] of [[-1.09,.88],[-.12,.85],[.95,.96]]){
      box(van,'Window gasket','#425d58',pos,1.82,side*.804,width,.66,.046,.022);
      box(van,'Window',glass,pos,1.825,side*.832,width-.08,.56,.028,.013);
      box(van,'Window glint','#8dacab',pos-.17,1.84,side*.85,.035,.52,.009).rotation.z=-.34;
    }
    box(van,'Door handle','#594f3c',.58,1.36,side*.845,.20,.044,.05,.018);
    box(van,'Door seam','#c46e3a',.38,.94,side*.825,.012,.62,.009);
    for(const pos of [-1.14,1.14]){
      const wheel=(name,color,z,r,h)=>{const obj=cyl(van,name,color,pos,.44,z*side,r,r,h,24);obj.rotation.x=Math.PI/2;};
      wheel('Tire',rubber,.80,.445,.23);wheel('Wheel rim','#e1d3ae',.924,.275,.047);wheel('Hubcap','#9bada4',.954,.15,.042);
    }
  }
  box(van,'Windshield','#405e58',1.775,1.82,0,.045,.68,1.38,.02);box(van,'Windshield glass',glass,1.803,1.82,0,.028,.584,1.29,.013);
  box(van,'Windshield split',cream,1.822,1.82,0,.018,.61,.04);box(van,'Bumper','#d7d8c6',1.85,.52,0,.16,.15,1.72,.06);
  for(const side of [-1,1]){const lamp=cyl(van,'Headlamp',trim,1.822,.99,side*.58,.127,.127,.08,16);lamp.rotation.z=Math.PI/2;box(van,'Indicator','#edac53',1.83,.79,side*.58,.06,.08,.19,.02);}
  for(let index=0;index<3;index++)box(van,'Grille','#705b41',1.835,.88+index*.068,0,.035,.024,.49);
  box(van,'Number plate',cream,1.943,.55,0,.018,.11,.38);
  for(const x of [-1.16,.21])box(van,'Roof rack','#59645a',x,2.425,0,.08,.09,1.55,.025);
  box(van,'Roof luggage','#c17842',-.52,2.62,-.12,1.76,.35,.95,.12);
  for(const x of [-1.06,.04])box(van,'Luggage strap','#735437',x,2.63,-.12,.079,.36,.963,.03);
  const roll=cyl(van,'Rolled blanket','#758f80',-.52,2.62,.52,.17,.17,1.64,20);roll.rotation.z=Math.PI/2;
  for(const [x,z,size,tint] of [[-2.82,-1.43,1.12,0],[-1.34,-1.90,1.31,1],[.13,-1.86,.88,0],[2.83,-1.55,.92,1]]){
    const pine=new THREE.Group();pine.name='Fir tree';pine.position.set(x,.08,z);pine.scale.setScalar(size);trees.add(pine);
    cyl(pine,'Trunk',bark,0,.44,0,.12,.17,.92,7);
    for(const [index,radius,base,height,col] of [[0,.89,.62,1.46,tint?'#557c60':'#64876a'],[1,.73,1.26,1.27,tint?'#6c916f':'#749779'],[2,.54,1.87,1.22,tint?'#83a17b':'#88a685']]){
      const branch=mesh(pine,'Needles',new THREE.ConeGeometry(radius,height,7),col,0,base+height/2,0);branch.rotation.y=index*.38+x;
    }
  }
  camp.position.set(2.17,.09,.97);
  for(let idx=0;idx<10;idx++){const ang=idx*Math.PI/5;rock(camp,idx%2?'#909181':'#b2afa0',Math.cos(ang)*.53,.10,Math.sin(ang)*.49,.18,.15,.16);}
  for(const ang of [-.65,.75]){const log=cyl(camp,'Firewood','#775032',0,.2,0,.11,.13,.91,8);log.rotation.set(Math.PI/2,0,ang);}
  for(const [x,z,h,col] of [[-.17,0,.66,'#e67b30'],[.14,-.06,.82,'#f59436'],[0,.15,.55,'#ffbc49']]){const flame=mesh(camp,'Flame',new THREE.ConeGeometry(.20,h,5),col,x,.25+h/2,z);flame.rotation.z=x*1.2;}
  for(const [x,z,sz] of [[3.05,1.88,.3],[3.33,1.55,.2],[-3.2,.14,.4],[-3.3,.57,.25],[1.46,-1.69,.42],[1.88,-1.52,.25],[-1.99,2.15,.17]])rock(land,'#a5a995',x,.13,z,sz,sz*.71,sz*.83);
  for(const [x,z] of [[3.2,-.4],[3.02,2.2],[-3.38,1.8],[-2.43,2.13],[.75,1.99],[1.25,-.96],[-2.04,-1.72],[2.85,-2.15]])for(let idx=0;idx<3;idx++)mesh(land,'Grass',new THREE.ConeGeometry(.068,.23+idx*.038,4),'#829756',x+.082*idx,.19,z+.045*idx).rotation.z=(idx-1)*.35;
  return [van,trees,camp,land];
}
