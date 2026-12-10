import { ApplyTrench, ResetTerrain, currentTrench, trenchLimits } from "../scene/SeaFloor.js";

const fields =
[
    { key: "centerX", label: "Center X", unit: "m", value: "0" },
    { key: "centerZ", label: "Center Z", unit: "m", value: "-60" },
    { key: "length", label: "Length", unit: "m", value: "120" },
    { key: "width", label: "Width", unit: "m", value: "30" },
    { key: "depth", label: "Depth", unit: "m", value: "25" },
    { key: "heading", label: "Heading", unit: "°", value: "0" },
];

const inputs = {};
let status;
let panel;
let toggle;

function Format(value)
{
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function SetStatus(text, kind)
{
    status.textContent = text;
    status.dataset.state = kind;
}

function ReadInputs()
{
    const values = {};
    const errors = [];

    for (const field of fields)
    {
        const input = inputs[field.key];
        const raw = input.value.trim();
        const limits = trenchLimits[field.key];
        let message = null;

        if (raw === "")
        {
            message = field.label + " is empty";
        }
        else if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(raw) || !Number.isFinite(Number(raw)))
        {
            message = field.label + " is not a number";
        }
        else if (Number(raw) < limits.min || Number(raw) > limits.max)
        {
            message = field.label + " must be between " + limits.min + " and " + limits.max;
        }

        input.setAttribute("aria-invalid", message ? "true" : "false");
        if (message)
        {
            errors.push(message);
        }
        else
        {
            values[field.key] = Number(raw);
        }
    }

    return { values, errors };
}

function OnApply()
{
    const { values, errors } = ReadInputs();
    if (errors.length > 0)
    {
        const kept = currentTrench ? " Previous trench kept." : " Terrain unchanged.";
        SetStatus("Error: " + errors.join("; ") + "." + kept, "error");
        return;
    }

    const trench = ApplyTrench(values);
    SetStatus(
        "Applied trench: center (" + Format(trench.centerX) + ", " + Format(trench.centerZ) + "), length " + Format(trench.length) +
        " m, width " + Format(trench.width) + " m, depth " + Format(trench.depth) + " m, heading " + Format(trench.heading) +
        "°. Floor at y = " + trench.floorY.toFixed(2) + " m.",
        "applied");
}

function OnReset()
{
    ResetTerrain();
    for (const field of fields)
    {
        inputs[field.key].setAttribute("aria-invalid", "false");
    }
    SetStatus("No trench applied. Terrain restored.", "idle");
}

function SetOpen(open)
{
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "Hide Trench" : "Seabed Trench";
}

export function Start()
{
    toggle = document.createElement("button");
    toggle.type = "button";
    toggle.id = "trench-toggle";
    toggle.className = "trench-toggle";
    toggle.setAttribute("aria-controls", "trench-panel");

    panel = document.createElement("section");
    panel.id = "trench-panel";
    panel.className = "trench-panel";
    panel.setAttribute("aria-label", "Seabed Trench");

    const title = document.createElement("h2");
    title.textContent = "Seabed Trench";
    panel.appendChild(title);

    const form = document.createElement("form");
    form.noValidate = true;
    form.addEventListener("submit", function(e)
    {
        e.preventDefault();
        OnApply();
    });

    const grid = document.createElement("div");
    grid.className = "trench-grid";
    for (const field of fields)
    {
        const limits = trenchLimits[field.key];
        const label = document.createElement("label");
        const span = document.createElement("span");
        span.textContent = field.label + " (" + field.unit + ")";
        const input = document.createElement("input");
        input.type = "text";
        input.inputMode = "decimal";
        input.id = "trench-" + field.key;
        input.name = field.key;
        input.value = field.value;
        input.autocomplete = "off";
        input.title = field.label + ": " + limits.min + " to " + limits.max;
        input.setAttribute("aria-invalid", "false");
        label.appendChild(span);
        label.appendChild(input);
        grid.appendChild(label);
        inputs[field.key] = input;
    }
    form.appendChild(grid);

    const hint = document.createElement("p");
    hint.className = "trench-hint";
    hint.textContent = "Heading 0° runs the length along -Z, 90° along +X. Depth is below the seabed at the center.";
    form.appendChild(hint);

    const buttons = document.createElement("div");
    buttons.className = "trench-buttons";
    const apply = document.createElement("button");
    apply.type = "submit";
    apply.id = "trench-apply";
    apply.textContent = "Apply Trench";
    const reset = document.createElement("button");
    reset.type = "button";
    reset.id = "trench-reset";
    reset.textContent = "Reset Terrain";
    reset.addEventListener("click", OnReset);
    buttons.appendChild(apply);
    buttons.appendChild(reset);
    form.appendChild(buttons);
    panel.appendChild(form);

    status = document.createElement("p");
    status.id = "trench-status";
    status.className = "trench-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    panel.appendChild(status);
    SetStatus("No trench applied.", "idle");

    // Keep typing in the panel from driving camera movement or the Escape menu.
    for (const element of [panel, toggle])
    {
        element.addEventListener("keydown", (e) => e.stopPropagation());
        element.addEventListener("keyup", (e) => e.stopPropagation());
    }

    toggle.addEventListener("click", () => SetOpen(panel.hidden));

    document.body.appendChild(toggle);
    document.body.appendChild(panel);
    SetOpen(window.innerWidth >= 700);

    window.seabedTrench = { apply: OnApply, reset: OnReset, state: () => currentTrench && { ...currentTrench } };
}
