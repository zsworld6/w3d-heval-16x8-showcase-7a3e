import * as SeaFloor from "../scene/SeaFloor.js";

const fields =
[
    { key: "centerX", label: "Center X", value: "0", min: -512, max: 512, unit: "m" },
    { key: "centerZ", label: "Center Z", value: "0", min: -512, max: 512, unit: "m" },
    { key: "length", label: "Length", value: "64", min: 0.1, max: 1024, unit: "m" },
    { key: "width", label: "Width", value: "24", min: 0.1, max: 1024, unit: "m" },
    { key: "depth", label: "Depth", value: "12", min: 0.1, max: 1000, unit: "m" },
    { key: "heading", label: "Heading", value: "0", min: -360, max: 360, unit: "°" },
];

let panel;
let toggleButton;
let statusElement;
let lastApplied = null;

function SetStatus(message, state)
{
    statusElement.textContent = message;
    statusElement.dataset.state = state;
}

function TogglePanel(forceOpen)
{
    const open = forceOpen === undefined ? !panel.classList.contains("is-open") : forceOpen;

    panel.classList.toggle("is-open", open);
    panel.setAttribute("aria-hidden", String(!open));
    toggleButton.setAttribute("aria-expanded", String(open));
    toggleButton.classList.toggle("is-open", open);
}

function FormatNumber(value)
{
    return String(value);
}

function MarkValid(input)
{
    input.removeAttribute("aria-invalid");
    input.classList.remove("invalid");
}

function MarkInvalid(input)
{
    input.setAttribute("aria-invalid", "true");
    input.classList.add("invalid");
}

function ValidateInputs(inputs)
{
    const values = {};
    const errors = [];

    for (const field of fields)
    {
        const input = inputs[field.key];
        const rawValue = input.value.trim();
        MarkValid(input);

        if (rawValue.length === 0)
        {
            errors.push(`Invalid ${field.label}: a value is required.`);
            MarkInvalid(input);
            continue;
        }

        const value = Number(rawValue);

        if (!Number.isFinite(value))
        {
            errors.push(`Invalid ${field.label}: enter a numeric value.`);
            MarkInvalid(input);
            continue;
        }

        if (value < field.min || value > field.max)
        {
            errors.push(`Invalid ${field.label}: must be between ${FormatNumber(field.min)} and ${FormatNumber(field.max)}.`);
            MarkInvalid(input);
            continue;
        }

        values[field.key] = value;
    }

    return { values, errors };
}

function ApplyTrench(inputs)
{
    const validation = ValidateInputs(inputs);

    if (validation.errors.length > 0)
    {
        SetStatus(`Error: ${validation.errors.join(" ")} Terrain unchanged.`, "error");
        return;
    }

    try
    {
        SeaFloor.ApplyTrench(validation.values);
        lastApplied = { ...validation.values };
        statusElement.dataset.parameters = JSON.stringify(lastApplied);
        SetStatus(
            `Trench applied: Center X ${FormatNumber(lastApplied.centerX)} m, Center Z ${FormatNumber(lastApplied.centerZ)} m, ` +
            `Length ${FormatNumber(lastApplied.length)} m, Width ${FormatNumber(lastApplied.width)} m, ` +
            `Depth ${FormatNumber(lastApplied.depth)} m, Heading ${FormatNumber(lastApplied.heading)}°.`,
            "applied"
        );
    }
    catch (error)
    {
        SetStatus(`Unable to apply trench: ${error.message}. Terrain unchanged.`, "error");
    }
}

function ResetTerrain()
{
    SeaFloor.ResetTerrain();
    lastApplied = null;
    delete statusElement.dataset.parameters;
    SetStatus("No trench applied.", "idle");
}

export function Start()
{
    toggleButton = document.createElement("button");
    toggleButton.id = "trench-toggle";
    toggleButton.className = "trench-toggle";
    toggleButton.type = "button";
    toggleButton.textContent = "Seabed Trench";
    toggleButton.setAttribute("aria-controls", "seabed-trench-panel");
    toggleButton.setAttribute("aria-expanded", "true");

    panel = document.createElement("section");
    panel.id = "seabed-trench-panel";
    panel.className = "trench-panel is-open";
    panel.setAttribute("aria-label", "Seabed Trench controls");
    panel.setAttribute("aria-hidden", "false");

    const header = document.createElement("div");
    header.className = "trench-panel-header";

    const titleGroup = document.createElement("div");
    const eyebrow = document.createElement("span");
    eyebrow.className = "trench-eyebrow";
    eyebrow.textContent = "Ocean floor tool";
    const title = document.createElement("h2");
    title.textContent = "Seabed Trench";
    titleGroup.appendChild(eyebrow);
    titleGroup.appendChild(title);

    const closeButton = document.createElement("button");
    closeButton.className = "trench-close";
    closeButton.type = "button";
    closeButton.textContent = "×";
    closeButton.setAttribute("aria-label", "Close Seabed Trench panel");
    closeButton.addEventListener("click", function() { TogglePanel(false); });

    header.appendChild(titleGroup);
    header.appendChild(closeButton);
    panel.appendChild(header);

    const description = document.createElement("p");
    description.className = "trench-description";
    description.textContent = "Carve a rotated rectangular excavation into the procedural sea floor.";
    panel.appendChild(description);

    const form = document.createElement("form");
    form.className = "trench-form";
    form.noValidate = true;

    const grid = document.createElement("div");
    grid.className = "trench-fields";
    const inputs = {};

    for (const field of fields)
    {
        const label = document.createElement("label");
        label.className = "trench-field";
        label.setAttribute("for", `trench-${field.key}`);

        const labelText = document.createElement("span");
        labelText.className = "trench-field-label";
        labelText.textContent = field.label;

        const unit = document.createElement("span");
        unit.className = "trench-field-unit";
        unit.textContent = field.unit;
        labelText.appendChild(unit);

        const input = document.createElement("input");
        input.id = `trench-${field.key}`;
        input.name = field.key;
        input.type = "text";
        input.inputMode = "decimal";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.value = field.value;
        input.setAttribute("aria-label", field.label);
        input.dataset.min = String(field.min);
        input.dataset.max = String(field.max);

        label.appendChild(labelText);
        label.appendChild(input);
        grid.appendChild(label);
        inputs[field.key] = input;
    }

    form.appendChild(grid);

    const actions = document.createElement("div");
    actions.className = "trench-actions";

    const applyButton = document.createElement("button");
    applyButton.id = "trench-apply";
    applyButton.className = "trench-apply";
    applyButton.type = "submit";
    applyButton.textContent = "Apply Trench";

    const resetButton = document.createElement("button");
    resetButton.id = "trench-reset";
    resetButton.className = "trench-reset";
    resetButton.type = "button";
    resetButton.textContent = "Reset Terrain";
    resetButton.addEventListener("click", ResetTerrain);

    actions.appendChild(applyButton);
    actions.appendChild(resetButton);
    form.appendChild(actions);

    form.addEventListener("submit", function(event)
    {
        event.preventDefault();
        ApplyTrench(inputs);
    });

    panel.appendChild(form);

    statusElement = document.createElement("p");
    statusElement.id = "trench-status";
    statusElement.className = "trench-status";
    statusElement.setAttribute("role", "status");
    statusElement.setAttribute("aria-live", "polite");
    statusElement.dataset.state = "idle";
    statusElement.textContent = "No trench applied.";
    panel.appendChild(statusElement);

    const limits = document.createElement("p");
    limits.className = "trench-limits";
    limits.textContent = "Center ±512 m · Length/Width 0.1–1024 m · Depth 0.1–1000 m · Heading ±360°";
    panel.appendChild(limits);

    toggleButton.addEventListener("click", function() { TogglePanel(); });
    document.body.appendChild(toggleButton);
    document.body.appendChild(panel);
}
