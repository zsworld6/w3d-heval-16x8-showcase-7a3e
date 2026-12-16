import {bookmark,update} from './gallery.js';
import {initial,validate} from './layout.js';

const icons={
  layers:'M12 3 2 8l10 5 10-5z M2 12l10 5 10-5M2 16l10 5 10-5',
  reset:'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  upload:'M4 16v4h16v-4M12 16V3m-5 5 5-5 5 5',
  download:'M4 16v4h16v-4M12 3v13m-5-5 5 5 5-5',
  cube:'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5M12 12v10',
  person:'M15 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M5 10l7 2 7-2M12 12v4m-4 6 4-6 4 6',
  mouse:'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 6v4',
  sliders:'M3 6h4m4 0h10M3 12h11m4 0h3M3 18h4m4 0h10M7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  down:'M6 9l6 6 6-6',
  eye:'M2 12Q12-4 22 12 12 28 2 12M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  history:'M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v6l4 2',
  save:'M4 3h12l5 5v13H3V3zM7 3v6h9V3M7 21v-8h10v8',
  disk:'M3 6a9 4 0 1 0 18 0 9 4 0 1 0-18 0v12a9 4 0 0 0 18 0V6M3 12a9 4 0 0 0 18 0',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  folder:'M2 6Q2 4 4 4h6l3 3h7q2 0 2 2v10H2zM2 10h20'
};
const byId=id=>document.getElementById(id);
const icon=name=>`<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
document.querySelectorAll('i').forEach(node=>node.innerHTML=icon(node.dataset.icon));
let layout=initial;
let timer;
function notify(message){
  const status=byId('status');
  status.textContent=message;
  status.hidden=false;
  clearTimeout(timer);
  timer=setTimeout(()=>status.hidden=true,4000);
}
function switchView(view){
  for(const id of ['overview','person'])byId(id).setAttribute('aria-pressed',id===view);
  bookmark(view);
}
for(const id of ['overview','person'])byId(id).onclick=()=>switchView(id);

const selector=byId('element');
const fields=['x','z','rotation'];
function selected(snapshot){
  return snapshot.objects.flatMap(node=>[node,...node.children]).find(node=>node.id===selector.value);
}
function inspect(error=''){
  const item=selected(layout);
  for(const field of fields)byId(field).value=item[field];
  byId('angle').value=item.rotation;
  byId('visible').checked=item.visible;
  byId('issue').textContent=error;
  byId('objectIcon').innerHTML=icon(item.id==='group'?'layers':'cube');
}
function activate(snapshot){
  layout=validate(snapshot);
  update(layout);
  inspect();
}
function edit(key,value){
  const candidate=structuredClone(layout);
  selected(candidate)[key]=value;
  try{activate(candidate)}catch(error){inspect(error.message)}
}
selector.onchange=()=>inspect();
for(const field of fields){
  const input=byId(field);
  input.onchange=()=>edit(field,input.valueAsNumber);
  input.onkeydown=event=>{
    if(event.key==='Enter')input.blur();
    if(event.key==='Escape')inspect();
  };
}
byId('angle').oninput=event=>edit('rotation',event.target.valueAsNumber);
byId('visible').onchange=event=>edit('visible',event.target.checked);
byId('reset').onclick=()=>{
  selector.value='group';
  activate(initial);
  switchView('overview');
  byId('name').value='';
  notify('Layout reset. Saved revisions kept.');
};
activate(initial);

const storageKey='exhibit-studio.revisions.v1';
let revisions=[];
function store(next){
  try{localStorage.setItem(storageKey,JSON.stringify(next))}
  catch{notify('Local storage unavailable. Changes not saved.');return false}
  revisions=next;
  list();
  return true;
}
function list(){
  const container=byId('revisions');
  container.replaceChildren();
  if(!revisions.length)container.innerHTML=`<div class="empty"><i>${icon('folder')}</i>No saved revisions yet</div>`;
  for(const revision of revisions){
    const row=document.createElement('div');
    row.className='entry';
    row.innerHTML=`<span></span><button>Load</button><button title="Delete" aria-label="Delete">${icon('trash')}</button>`;
    row.firstChild.textContent=revision.name;
    row.children[1].onclick=()=>{
      try{
        activate(revision.layout);
        byId('name').value=revision.name;
        notify('Revision loaded');
      }catch(error){notify(error.message)}
    };
    row.lastChild.onclick=()=>{
      if(store(revisions.filter(entry=>entry!==revision)))notify('Revision deleted');
    };
    container.append(row);
  }
}
try{
  const saved=JSON.parse(localStorage.getItem(storageKey)??'[]');
  if(Array.isArray(saved))revisions=saved.filter(entry=>typeof entry?.name==='string');
}catch{notify('Could not read local revisions.')}
list();
byId('saveForm').onsubmit=event=>{
  event.preventDefault();
  const name=byId('name').value.trim();
  if(!name)return notify('Enter a revision name.');
  if(store([{name,layout},...revisions.filter(entry=>entry.name!==name)])){
    byId('name').value='';
    notify('Revision saved');
  }
};
byId('export').onclick=()=>{
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(layout,null,2)],{type:'application/json'}));
  link.download='exhibit-layout.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
byId('import').onclick=()=>byId('file').click();
byId('file').onchange=async event=>{
  const file=event.target.files[0];
  if(!file)return;
  event.target.value='';
  try{
    activate(JSON.parse(await file.text()));
    notify('Layout imported');
  }catch(error){notify('Import failed: '+(error instanceof SyntaxError?'Invalid JSON.':error.message))}
};
