import * as SeaFloor from "../scene/SeaFloor.js";
import { body } from "./Scene.js";

const fields =
[
    { key: "centerX", label: "Center X", id: "trench-center-x", value: "0", min: -SeaFloor.halfSize, max: SeaFloor.halfSize },
    { key: "centerZ", label: "Center Z", id: "trench-center-z", value: "0", min: -SeaFloor.halfSize, max: SeaFloor.halfSize },
    { key: "length", label: "Length", id: "trench-length", value: "120", min: 0, max: SeaFloor.worldSize, exclusiveMin: true },
    { key: "width", label: "Width", id: "trench-width", value: "40", min: 0, max: SeaFloor.worldSize, exclusiveMin: true },
    { key: "depth", label: "Depth", id: "trench-depth", value: "30", min: 0, max: 500, exclusiveMin: true },
    { key: "heading", label: "Heading (°)", id: "trench-heading", value: "30", min: -360, max: 360 },
];

let panel;
let toggleButton;
let statusDiv;
const inputs = {};

function SetStatus(message, isError)
{
    statusDiv.textContent = message;
    statusDiv.classList.toggle("error", isError);
}

function RangeMessage(field)
{
    if (field.exclusiveMin)
    {
        return field.label + " must be greater than " + field.min + " and at most " + field.max + ".";
    }

    return field.label + " must be between " + field.min + " and " + field.max + ".";
}

function ReadParams()
{
    const params = {};

    for (const field of fields)
    {
        const raw = inputs[field.key].value.trim();

        if (raw === "")
        {
            return { error: field.label + " is required." };
        }

        const value = Number(raw);

        if (!Number.isFinite(value))
        {
            return { error: field.label + " must be a number." };
        }

        if (value > field.max || (field.exclusiveMin ? value <= field.min : value < field.min))
        {
            return { error: RangeMessage(field) };
        }

        params[field.key] = value;
    }

    return { params };
}

function ApplyTrench()
{
    const result = ReadParams();

    if (result.error)
    {
        SetStatus("Error: " + result.error, true);
        return;
    }

    const params = result.params;
    SeaFloor.ApplyTrench(params);

    SetStatus("Applied trench: center (" + params.centerX + ", " + params.centerZ + "), length " + params.length +
        ", width " + params.width + ", depth " + params.depth + ", heading " + params.heading + "°.", false);
}

function ResetTerrain()
{
    SeaFloor.ResetTerrain();
    SetStatus("No trench applied.", false);
}

function TogglePanel()
{
    const hidden = panel.classList.toggle("hidden");
    toggleButton.setAttribute("aria-expanded", String(!hidden));
    toggleButton.classList.toggle("active", !hidden);
}

export function Start()
{
    const wrapper = document.createElement("div");
    wrapper.className = "trench-ui";

    toggleButton = document.createElement("button");
    toggleButton.type = "button";
    toggleButton.id = "trench-toggle";
    toggleButton.className = "trench-toggle active";
    toggleButton.textContent = "Seabed Trench";
    toggleButton.setAttribute("aria-expanded", "true");
    toggleButton.setAttribute("aria-controls", "trench-panel");
    toggleButton.addEventListener("click", TogglePanel);
    wrapper.appendChild(toggleButton);

    panel = document.createElement("div");
    panel.id = "trench-panel";
    panel.className = "trench-panel";

    const title = document.createElement("h2");
    title.textContent = "Seabed Trench";
    panel.appendChild(title);

    const fieldsDiv = document.createElement("div");
    fieldsDiv.className = "trench-fields";

    for (const field of fields)
    {
        const label = document.createElement("label");
        label.textContent = field.label;
        label.htmlFor = field.id;

        const input = document.createElement("input");
        input.type = "text";
        input.id = field.id;
        input.inputMode = "decimal";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.value = field.value;

        label.appendChild(input);
        fieldsDiv.appendChild(label);
        inputs[field.key] = input;
    }

    panel.appendChild(fieldsDiv);

    const actionsDiv = document.createElement("div");
    actionsDiv.className = "trench-actions";

    const applyButton = document.createElement("button");
    applyButton.type = "button";
    applyButton.id = "trench-apply";
    applyButton.textContent = "Apply Trench";
    applyButton.addEventListener("click", ApplyTrench);
    actionsDiv.appendChild(applyButton);

    const resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.id = "trench-reset";
    resetButton.textContent = "Reset Terrain";
    resetButton.addEventListener("click", ResetTerrain);
    actionsDiv.appendChild(resetButton);

    panel.appendChild(actionsDiv);

    statusDiv = document.createElement("div");
    statusDiv.id = "trench-status";
    statusDiv.className = "trench-status";
    statusDiv.setAttribute("role", "status");
    statusDiv.setAttribute("aria-live", "polite");
    statusDiv.textContent = "No trench applied.";
    panel.appendChild(statusDiv);

    wrapper.appendChild(panel);

    for (const eventName of ["keydown", "keyup", "keypress"])
    {
        wrapper.addEventListener(eventName, function(event)
        {
            event.stopPropagation();
        });
    }

    body.appendChild(wrapper);
}
