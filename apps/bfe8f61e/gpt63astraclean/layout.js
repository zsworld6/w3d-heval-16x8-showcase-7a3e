function item(id,x,z,rotation=0,children=[]){
  return {id,x,z,rotation,visible:true,children};
}
export const initial={version:1,objects:[
  item('group',0,0,0,[item('plinth',-1.75,.12),item('panel',2.92,-.46,-14)]),
  item('bench',.64,2.52)
]};

const footprints={plinth:[.88,.88],panel:[.965,.32],bench:[1.52,.413]};
function exactKeys(value,expected){
  if(!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==Object.keys(expected).length || !Object.keys(expected).every(key=>Object.hasOwn(value,key)))throw Error('Invalid layout structure.');
}
function checkNodes(nodes,expected,parentX=0,parentZ=0,parentAngle=0){
  if(!Array.isArray(nodes) || nodes.length!==expected.length)throw Error('Invalid element hierarchy.');
  const cosine=Math.cos(parentAngle),sine=Math.sin(parentAngle);
  for(const [index,node] of nodes.entries()){
    const schema=expected[index];
    exactKeys(node,schema);
    if(node.id!==schema.id)throw Error('Invalid element hierarchy.');
    if(![node.x,node.z,node.rotation].every(Number.isFinite) || typeof node.visible!=='boolean')throw Error('Invalid element properties.');
    if(Math.abs(node.rotation)>180)throw Error('Rotation must be between −180° and 180°.');
    const x=parentX+node.x*cosine+node.z*sine;
    const z=parentZ-node.x*sine+node.z*cosine;
    const angle=parentAngle+node.rotation*Math.PI/180;
    const [halfWidth,halfDepth]=footprints[node.id]??[0,0];
    const width=halfWidth*Math.abs(Math.cos(angle))+halfDepth*Math.abs(Math.sin(angle));
    const depth=halfWidth*Math.abs(Math.sin(angle))+halfDepth*Math.abs(Math.cos(angle));
    if(Math.abs(x)+width>5+1e-10 || Math.abs(z)+depth>4+1e-10)throw Error('Outside room bounds. Keep all elements inside the 10 × 8 m floor.');
    checkNodes(node.children,schema.children,x,z,angle);
  }
}
export function validate(layout){
  exactKeys(layout,initial);
  if(layout.version!==1)throw Error('Unsupported layout version.');
  checkNodes(layout.objects,initial.objects);
  return layout;
}
