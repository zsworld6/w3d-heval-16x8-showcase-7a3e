import { SetTrench } from "./scene/SeaFloor.js";

const form = document.querySelector("#trench-form");
const status = document.querySelector("#status");
const panel = document.querySelector("#trench-panel");
const toggle = document.querySelector("#panel-toggle");
const fields = [
    ["centerX", "Center X", -512, 512],
    ["centerZ", "Center Z", -512, 512],
    ["length", "Length", 1, 1024],
    ["width", "Width", 1, 1024],
    ["depth", "Depth", 1, 1000],
    ["heading", "Heading", -360, 360]
];

toggle.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
});

form.addEventListener("submit", event => {
    event.preventDefault();
    const values = {};
    for (const [name, label, min, max] of fields) {
        const input = form.elements[name];
        const value = Number(input.value);
        if (input.value.trim() === "" || !Number.isFinite(value) || value < min || value > max) {
            status.textContent = `${label} must be a number from ${min} to ${max}.`;
            status.parentElement.parentElement.classList.add("error");
            input.focus();
            return;
        }
        values[name] = value;
    }
    SetTrench(values);
    status.parentElement.parentElement.classList.remove("error");
    status.textContent = `Applied · X ${values.centerX}, Z ${values.centerZ} · ${values.length} × ${values.width} m · depth ${values.depth} m · heading ${values.heading}°`;
});

document.querySelector("#reset").addEventListener("click", () => {
    SetTrench();
    status.parentElement.parentElement.classList.remove("error");
    status.textContent = "Original terrain — no trench applied";
});
