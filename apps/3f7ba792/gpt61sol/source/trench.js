import { ApplyTrench, ResetTerrain } from './scene/SeaFloor.js';

const form = document.querySelector('#trench-form');
const status = document.querySelector('#trench-status');
const error = document.querySelector('#trench-error');
const toggle = document.querySelector('#trench-toggle');
toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    document.querySelector('#trench-panel').hidden = !open;
    document.querySelector('#toggle-symbol').textContent = open ? '−' : '+';
});
form.addEventListener('submit', event => {
    event.preventDefault();
    try {
        const p = ApplyTrench(Object.fromEntries(new FormData(form)));
        status.textContent = `Applied · Center (${p.centerX}, ${p.centerZ}) m · Length ${p.length} m · Width ${p.width} m · Depth ${p.depth} m · Heading ${p.heading}°`;
        error.textContent = '';
    } catch (e) {
        error.textContent = e.message;
    }
});
document.querySelector('#reset-terrain').addEventListener('click', () => {
    ResetTerrain();
    status.textContent = 'Original terrain';
    error.textContent = '';
});
