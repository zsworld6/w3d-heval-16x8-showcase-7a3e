import {hero,artwork} from './art.js'

const find = selector=>document.querySelector(selector)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const letters = document.querySelectorAll('.cube b')
const cube = find('.cube')
const rotation = cube.getAnimations()[0]
function updateLetters(){
  const step = Math.floor(rotation.currentTime*12/1400)
  letters[(step+3)%4].textContent = 'NORBSTUDIO'[(step+3)%10]
  if(step<13) requestAnimationFrame(updateLetters)
}
if(rotation) updateLetters()

const menu = find('#menu')
document.addEventListener('click',event=>{
  const open = event.target===menu && menu.getAttribute('aria-expanded')==='false'
  menu.setAttribute('aria-expanded',open)
  find('nav').classList.toggle('open',open)
})

find('form').onsubmit = event=>{
  event.preventDefault()
  const fields = new FormData(event.target)
  const subject = encodeURIComponent(`Project inquiry from ${fields.get('name')}`)
  const body = encodeURIComponent(`${fields.get('message')}\n\n${fields.get('name')}\n${fields.get('email')}`)
  location.href = `mailto:hello@norbstudio.com?subject=${subject}&body=${body}`
}

const change = hero(find('canvas'),reduced)
for(const direction of [-1,1]){
  find(direction===1?'.next':'.prev').onclick = ()=>{
    const index = change(direction)
    find('#current').textContent = `0${index+1}`
    find('.count').style.setProperty('--offset',`${100*index}%`)
  }
}

const paragraph = find('#studio p')
const words = paragraph.textContent.split(' ').map(word=>{
  const span = document.createElement('span')
  span.textContent = word+' '
  return span
})
paragraph.replaceChildren(...words)
const cards = artwork(find('#helix'))
function progress(selector){
  const section = find(selector)
  return Math.max(0,Math.min(1,-section.getBoundingClientRect().top/(section.offsetHeight-section.firstElementChild.offsetHeight)))
}
function scroll(){
  const story = progress('#studio')
  words.forEach((word,index)=>word.style.opacity = reduced || index<6+story*words.length?1:.24)
  if(!reduced) paragraph.style.transform = `translateY(${(1-story)*4}vh) scale(${.93+story*.07})`
  const slide = progress('#work')*(cards.length-1)
  const active = Math.round(slide)
  find('.caption').textContent = `0${active+1}  /  ${cards[active].alt}`
  cards.forEach((image,index)=>{
    const offset = index-slide
    const angle = offset*1.27
    const depth = (Math.cos(angle)-1)*Math.min(420,innerWidth*.42)
    const left = Math.sin(angle)*innerWidth*.39
    image.style.transform = `translate3d(${left}px,${offset*29}vh,${depth}px) rotateY(${angle*.64}rad)`
    image.style.opacity = Math.max(0,1-Math.abs(offset)*.32)
  })
}
window.addEventListener('scroll',scroll,{passive:true})
window.addEventListener('resize',scroll)
scroll()
