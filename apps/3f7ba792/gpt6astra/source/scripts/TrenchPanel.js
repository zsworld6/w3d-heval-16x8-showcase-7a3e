import { ApplyTrench, ResetTerrain, trenchFields } from "../scene/SeaFloor.js";

const form = document.querySelector("#trench-form");
const status = document.querySelector("#trench-status");
const error = document.querySelector("#trench-error");
for (const [key, field] of Object.entries(trenchFields)) {
    const label = document.createElement("label");
    label.textContent = field.label;
    const wrapper = document.createElement("span");
    wrapper.className = "number-field";
    const input = document.createElement("input");
    Object.assign(input, { type: "number", name: key, id: key, min: field.min, max: field.max, step: "any", value: field.value });
    input.setAttribute("aria-label", field.label);
    const unit = document.createElement("span");
    unit.textContent = field.unit;
    wrapper.append(input, unit);
    label.append(wrapper);
    const group = key.startsWith("center") ? "position" : key === "heading" ? "heading" : "dimension";
    document.querySelector(`#${group}-fields`).append(label);
}
form.addEventListener("submit", event => {
    event.preventDefault();
    try {
        const values = ApplyTrench(Object.fromEntries(new FormData(form)));
        error.hidden = true;
        status.className = "applied";
        status.textContent = `Applied · Center (${values.centerX}, ${values.centerZ}) m · ${values.length} × ${values.width} m · Depth ${values.depth} m · Heading ${values.heading}°`;
    } catch (reason) {
        error.textContent = reason.message;
        error.hidden = false;
    }
});
document.querySelector("#reset-terrain").addEventListener("click", () => {
    ResetTerrain();
    status.textContent = "Original terrain";
    status.className = "";
    error.hidden = true;
});
document.querySelector("#trench-toggle").addEventListener("click", event => {
    const toggle = event.currentTarget;
    const expanded = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", expanded);
    document.querySelector("#trench-panel").hidden = !expanded;
    document.querySelector("#toggle-symbol").textContent = expanded ? "−" : "+";
});
