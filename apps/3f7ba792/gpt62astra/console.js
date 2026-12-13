const fields = [
    ['x', 'Center X', 0, -512, 512], ['z', 'Center Z', 0, -512, 512],
    ['length', 'Length', 120, 1, 1024], ['width', 'Width', 40, 1, 1024],
    ['depth', 'Depth', 500, 1, 1000], ['heading', 'Heading', 0, 0, 360]
];
const select = selector => document.querySelector(selector);
const form = select('#trench');
form.addEventListener('submit', event => event.preventDefault());
for (const [name, label, value, min, max] of fields) {
    const unit = name === 'heading' ? '°' : 'm';
    const wrapper = document.createElement('label');
    wrapper.innerHTML = `${label}<span class="field"><input type="number" aria-label="${label}" name="${name}" required step="any" min="${min}" max="${max}" value="${value}"><em>${unit}</em></span>`;
    wrapper.title = `${label}: ${min} to ${max}${unit}` + (name === 'depth' ? ' below sea level' : name === 'heading' ? ' from +X toward +Z' : '');
    select('#fields').append(wrapper);
}
const model = select('#model');
function project(column, row, drop = 0) {
    return `${150 + column * 10 - row * 6.7},${47 + row * 3.6 + column * 2.5 + drop}`;
}
function facet(points, fill, stroke) {
    const polygon = document.createElementNS(model.namespaceURI, 'polygon');
    polygon.setAttribute('points', points.join(' '));
    polygon.setAttribute('stroke', stroke);
    polygon.setAttribute('stroke-width', '.7');
    polygon.setAttribute('fill', fill);
    model.append(polygon);
}
for (let row = -5; row < 5; row++) {
    for (let column = -8; column < 8; column++) {
        const floor = column >= -5 && column < 5 && row >= -2 && row < 2;
        const depth = floor ? 13 : 0;
        const points = [[column,row],[column+1,row],[column+1,row+1],[column,row+1]];
        facet(points.map(([col,line]) => project(col,line,depth)),floor ? '#62462f' : '#242931',floor ? '#d99755' : '#646b70');
        if (floor && row === -2) facet([project(column,row),project(column+1,row),project(column+1,row,13),project(column,row,13)],'#8b5e3a','#f4af67');
        if (floor && column === -5) facet([project(column,row),project(column,row+1),project(column,row+1,13),project(column,row,13)],'#64442e','#e49e5a');
    }
}
select('#toggle').onclick = () => {
    const panel = select('#panel');
    panel.hidden = !panel.hidden;
    select('#toggle').setAttribute('aria-expanded', String(!panel.hidden));
};
await import('./source/script.js');
const {updateTrench} = await import('./source/scene/SeaFloor.js');
const {camera, cameraForward} = await import('./source/scripts/Scene.js');
function clearErrors() {
    select('#error').textContent = '';
    for (const input of form.querySelectorAll('input')) input.removeAttribute('aria-invalid');
}
form.onsubmit = event => {
    event.preventDefault();
    clearErrors();
    const parameters = {};
    for (const [name, label, , min, max] of fields) {
        const input = form.elements.namedItem(name);
        const number = input.valueAsNumber;
        if (!Number.isFinite(number) || number < min || number > max) {
            input.setAttribute('aria-invalid', 'true');
            select('#error').textContent = `${label}: enter a number from ${min} to ${max}.`;
            input.focus();
            return;
        }
        parameters[name] = number;
    }
    updateTrench(parameters);
    const {x, z, length, width, depth, heading} = parameters;
    select('#state').textContent = `Trench applied · Center (${x}, ${z}) · ${length} × ${width} m · Depth ${depth} m · Heading ${heading}°`;
};
select('#reset').onclick = () => {
    updateTrench(null);
    clearErrors();
    select('#state').textContent = 'Original terrain · No trench applied';
};
setInterval(() => {
    const {x, y, z} = camera.position;
    select('#position').textContent = `X ${x.toFixed(1)}   Y ${y.toFixed(1)}   Z ${z.toFixed(1)}`;
    select('#needle').setAttribute('transform', `rotate(${Math.atan2(-cameraForward.x, -cameraForward.z) * 180 / Math.PI} 20 20)`);
    select('.view-caption strong').textContent = y >= 0 ? 'Ocean surface' : 'Below surface';
}, 200);
