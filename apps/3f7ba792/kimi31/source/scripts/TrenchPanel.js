import { ApplyTrench, ResetTerrain, trenchLimits } from "../scene/SeaFloor.js";

const fields = [
    { key: "centerX", label: "Center X", unit: "m", value: 0 },
    { key: "centerZ", label: "Center Z", unit: "m", value: 0 },
    { key: "length", label: "Length", unit: "m", value: 96 },
    { key: "width", label: "Width", unit: "m", value: 40 },
    { key: "depth", label: "Depth", unit: "m", value: 24 },
    { key: "heading", label: "Heading", unit: "°", value: 0 }
];

function FormatNumber(value)
{
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

function FieldMarkup(field)
{
    const limits = trenchLimits[field.key];
    const inputId = `trench-${field.key}`;
    const hintId = `${inputId}-range`;

    return `
        <label class="trench-field" for="${inputId}">
            <span class="trench-field-name">${field.label}<span class="trench-unit">${field.unit}</span></span>
            <input id="${inputId}" name="${field.key}" type="number" inputmode="decimal" step="any"
                min="${limits.min}" max="${limits.max}" value="${field.value}" required
                autocomplete="off" spellcheck="false" aria-label="${field.label}" aria-describedby="${hintId}">
            <span class="trench-range" id="${hintId}">${limits.min} to ${limits.max}</span>
        </label>`;
}

export function Start()
{
    const toggle = document.createElement("button");
    toggle.id = "trench-toggle";
    toggle.className = "trench-toggle";
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-controls", "trench-panel");
    toggle.innerHTML = `
        <span class="trench-toggle-mark" aria-hidden="true"><i></i><i></i><i></i></span>
        <span>Seabed Trench</span>
        <span class="trench-toggle-chevron" aria-hidden="true"></span>`;

    const panel = document.createElement("section");
    panel.id = "trench-panel";
    panel.className = "trench-panel";
    panel.setAttribute("aria-label", "Seabed Trench controls");
    panel.innerHTML = `
        <header class="trench-header">
            <div>
                <p class="trench-eyebrow">Terrain instruments / 01</p>
                <h1>Seabed Trench</h1>
            </div>
            <button id="trench-close" class="trench-close" type="button" aria-label="Close Seabed Trench panel">
                <span aria-hidden="true"></span>
            </button>
        </header>
        <p class="trench-intro">Cut a level-ceiling excavation into the procedural seabed. Each application starts from untouched terrain.</p>
        <form id="trench-form" novalidate>
            <div class="trench-field-grid">
                ${fields.map(FieldMarkup).join("")}
            </div>
            <p class="trench-heading-note">Heading 0° runs along +X; positive angles rotate toward +Z.</p>
            <div class="trench-actions">
                <button id="apply-trench" class="trench-apply" type="submit" disabled>Apply Trench</button>
                <button id="reset-terrain" class="trench-reset" type="button" disabled>Reset Terrain</button>
            </div>
        </form>
        <div class="trench-status-wrap">
            <span class="trench-status-label">Status</span>
            <output id="trench-status" class="trench-status" data-state="ready" role="status" aria-live="polite" aria-atomic="true">No trench applied · Original terrain intact.</output>
        </div>
        <p class="trench-footnote"><span aria-hidden="true"></span>Ocean, blocks, and camera remain unchanged.</p>`;

    document.body.append(toggle, panel);

    const form = panel.querySelector("#trench-form");
    const status = panel.querySelector("#trench-status");
    const close = panel.querySelector("#trench-close");

    function SetOpen(open)
    {
        panel.hidden = !open;
        toggle.setAttribute("aria-expanded", String(open));
        toggle.classList.toggle("is-collapsed", !open);
    }

    function ShowStatus(message, state)
    {
        status.textContent = message;
        status.dataset.state = state;
    }

    toggle.addEventListener("click", function()
    {
        SetOpen(panel.hidden);
    });

    close.addEventListener("click", function()
    {
        SetOpen(false);
        toggle.focus({ preventScroll: true });
    });

    for (const field of fields)
    {
        const input = form.elements.namedItem(field.key);
        input.addEventListener("input", function()
        {
            input.removeAttribute("aria-invalid");
        });
    }

    form.addEventListener("submit", function(event)
    {
        event.preventDefault();
        const values = {};

        for (const field of fields)
        {
            const input = form.elements.namedItem(field.key);
            const rawValue = input.value.trim();
            const value = Number(rawValue);
            const limits = trenchLimits[field.key];

            if (rawValue === "")
            {
                input.setAttribute("aria-invalid", "true");
                ShowStatus(`${field.label} is empty. Enter a value from ${limits.min} to ${limits.max}.`, "error");
                input.focus();
                return;
            }

            if (!Number.isFinite(value))
            {
                input.setAttribute("aria-invalid", "true");
                ShowStatus(`${field.label} must be a finite number.`, "error");
                input.focus();
                return;
            }

            if (value < limits.min || value > limits.max)
            {
                input.setAttribute("aria-invalid", "true");
                ShowStatus(`${field.label} is out of range. Use ${limits.min} to ${limits.max}.`, "error");
                input.focus();
                return;
            }

            values[field.key] = value;
        }

        const applied = ApplyTrench(values);
        ShowStatus(
            `Applied · Center (${FormatNumber(applied.centerX)}, ${FormatNumber(applied.centerZ)}) m · ` +
            `Length ${FormatNumber(applied.length)} m · Width ${FormatNumber(applied.width)} m · ` +
            `Depth ${FormatNumber(applied.depth)} m · Heading ${FormatNumber(applied.heading)}° · ` +
            `Ceiling ${FormatNumber(applied.ceiling)} m.`,
            "applied"
        );
    });

    panel.querySelector("#reset-terrain").addEventListener("click", function()
    {
        ResetTerrain();
        for (const field of fields)
        {
            form.elements.namedItem(field.key).removeAttribute("aria-invalid");
        }
        ShowStatus("No trench applied · Untouched terrain and normals restored.", "reset");
    });
}

export function SetReady()
{
    document.querySelector("#apply-trench").disabled = false;
    document.querySelector("#reset-terrain").disabled = false;
}
