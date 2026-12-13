import {createGallery,initial,names,validate} from './gallery.js';

const paths={cube:'m12 2 9 5v10l-9 5-9-5V7Zm0 10 9-5m-9 5L3 7m9 5v10',sliders:'M4 6h6m4 0h6M4 17h10m4 0h2M10 3v6m6 5v6',layers:'m12 3 9 5-9 5-9-5Zm-9 10 9 5 9-5M3 17l9 5 9-5',person:'M9 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0M6 21v-3a6 6 0 0 1 12 0v3',mouse:'M6 8a6 6 0 0 1 12 0v8a6 6 0 0 1-12 0Zm6-3v5',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm7 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0',history:'M3 10a9 9 0 1 1 1 7M3 4v6h6m3-4v6l4 2',file:'M6 3h8l5 5v13H6Zm8 0v6h5M9 14h7m-7 3h5',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',save:'M4 3h13l4 4v14H4Zm4 0v7h8V3M8 21v-7h9v7',down:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',up:'M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5',reset:'M3 4v6h6M3.5 10a8.5 8.5 0 1 1 1 7'};
document.querySelectorAll('[data-icon]').forEach(el=>{el.innerHTML=`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[el.dataset.icon]}"/></svg>`});
const byId=id=>document.getElementById(id), copy=data=>JSON.parse(JSON.stringify(data));
let layout=copy(initial), selected='display',gallery,toastTimer;
function notice(text){byId('toast').textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{byId('toast').textContent=''},4500)}
function flat(data){return data.elements.flatMap(item=>[item,...item.children])}
function chosen(data){return flat(data).find(item=>item.id===selected)}
for(const item of flat(initial)){const nested=['plinth','panel'].includes(item.id);byId('element').add(new Option((nested?'↳  ':'')+names[item.id],item.id))}
function sync(){const item=chosen(layout);byId('element').value=selected;byId('posx').value=item.x;byId('posz').value=item.z;byId('rot').value=item.rotation;byId('slider').value=item.rotation;byId('vis').setAttribute('aria-checked',String(item.visible));byId('error').textContent='';gallery?.sync(layout,selected)}
function select(id){selected=id;sync()}
try{gallery=createGallery(byId('stage'),select)}catch(error){notice('3D viewport unavailable. Enable WebGL to view the gallery.');console.error(error)}
sync();byId('element').onchange=event=>select(event.target.value);
function edit(key,value){const draft=copy(layout);chosen(draft)[key]=value;try{validate(draft);layout=draft;sync()}catch(error){sync();byId('error').textContent=error.message}}
for(const [id,key] of [['posx','x'],['posz','z'],['rot','rotation']]){const input=byId(id);input.onchange=()=>edit(key,input.valueAsNumber);input.onkeydown=event=>{if(event.key==='Enter')input.blur();if(event.key==='Escape'){sync();input.blur()}}}
byId('slider').oninput=event=>edit('rotation',Number(event.target.value));byId('vis').onclick=()=>edit('visible',!chosen(layout).visible);
function camera(mode){gallery?.cameraView(mode);for(const id of ['overview','person']){byId(id).classList.toggle('active',mode===id);byId(id).setAttribute('aria-pressed',String(mode===id))}}
for(const id of ['overview','person'])byId(id).onclick=()=>camera(id);
const storageKey='exhibit-atlas.revisions.v1';
function revisions(){const items=JSON.parse(localStorage.getItem(storageKey)||'[]');if(!Array.isArray(items))throw Error('Could not read saved revisions.');return items}
function refresh(preferred){const list=revisions(),select=byId('saved');select.replaceChildren();if(!list.length)select.add(new Option('No saved revisions',''));else for(const entry of list)select.add(new Option(entry.name,entry.name));if(preferred)select.value=preferred;select.disabled=byId('load').disabled=byId('delete').disabled=!list.length}
function safe(action){return ()=>{try{action()}catch(error){notice(error.message||'Could not access local storage.')}}}
safe(()=>refresh())();byId('save').onclick=safe(()=>{const name=byId('name').value.trim();if(!name){byId('name').focus();notice('Enter a revision name first.');return}const list=revisions().filter(entry=>entry.name!==name);list.push({name,layout});localStorage.setItem(storageKey,JSON.stringify(list));refresh(name);notice(`Saved “${name}”.`)});
byId('load').onclick=safe(()=>{const name=byId('saved').value,entry=revisions().find(entry=>entry.name===name);if(!entry)throw Error('Revision not found.');layout=validate(entry.layout);byId('name').value=name;sync();notice(`Loaded “${name}”.`)});
byId('delete').onclick=safe(()=>{const name=byId('saved').value;localStorage.setItem(storageKey,JSON.stringify(revisions().filter(entry=>entry.name!==name)));refresh();notice(`Deleted “${name}”.`)});
byId('reset').onclick=()=>{layout=copy(initial);select('display');camera('overview');byId('name').value='';notice('Default layout restored. Saved revisions are unchanged.')};
byId('export').onclick=()=>{const blob=new Blob([JSON.stringify(layout,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='exhibit-atlas-layout.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notice('Layout exported.')};
byId('import').onclick=()=>byId('file').click();byId('file').onchange=async event=>{const file=event.target.files[0];if(!file)return;try{const next=validate(JSON.parse(await file.text()));layout=next;sync();notice('Layout imported.')}catch(error){notice(`Import rejected: ${error instanceof SyntaxError?'Invalid JSON.':error.message}`)}finally{event.target.value=''}};
