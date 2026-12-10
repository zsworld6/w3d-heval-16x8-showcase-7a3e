import * as THREE from "three";
import { ApplyTrench, GetAppliedTrench, ResetTerrain, trenchDefaults, trenchLimits } from "../scene/SeaFloor.js";
import { FocusCamera } from "./Control.js";

const fieldDefinitions =
[
    { key: "centerX", label: "Center X", unit: "world units", range: "(-500 to 500)" },
    { key: "centerZ", label: "Center Z", unit: "world units", range: "(-500 to 500)" },
    { key: "length", label: "Length", unit: "world units", range: "(8 to 512)" },
    { key: "width", label: "Width", unit: "world units", range: "(8 to 512)" },
    { key: "depth", label: "Depth", unit: "world units", range: "(1 to 400)" },
    { key: "heading", label: "Heading", unit: "degrees", range: "(-180 to 180)" }
];

const fieldLabels = new Map(fieldDefinitions.map(function(definition) { return [definition.key, definition.label]; }));

let panel;
let toggleButton;
let statusElement;
const inputs = new Map();

function FormatValue(value)
{
    return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

function SetStatus(message, kind)
{
    statusElement.className = "trench-status" + (kind ? " " + kind : "");
    statusElement.textContent = message;
}

function ShowAppliedTrench()
{
    const trench = GetAppliedTrench();

    if (trench === null)
    {
        SetStatus("No trench applied. The seabed is untouched.", "");
        return;
    }

    SetStatus("Applied trench: center (" + FormatValue(trench.centerX) + ", " + FormatValue(trench.centerZ) + "), length " + FormatValue(trench.length) + ", width " + FormatValue(trench.width) + ", depth " + FormatValue(trench.depth) + ", heading " + FormatValue(trench.heading) + " degrees.", "applied");
}

function SetPanelVisible(visible)
{
    panel.classList.toggle("trench-panel-hidden", !visible);
    toggleButton.setAttribute("aria-expanded", visible ? "true" : "false");
    toggleButton.classList.toggle("trench-toggle-active", visible);
}

function TogglePanel()
{
    SetPanelVisible(panel.classList.contains("trench-panel-hidden"));
}

function ReadParameters()
{
    const parameters = {};

    for (const definition of fieldDefinitions)
    {
        parameters[definition.key] = inputs.get(definition.key).value;
    }

    return parameters;
}

function ApplyFromPanel()
{
    try
    {
        const trench = ApplyTrench(ReadParameters());

        FocusCamera(
            new THREE.Vector3(trench.centerX, trench.floorY + 92, trench.centerZ + 74),
            new THREE.Vector3(trench.centerX, trench.floorY + 4, trench.centerZ));

        ShowAppliedTrench();
    }
    catch (error)
    {
        const message = error.message.replace(/Invalid (\w+):/, function(match, key)
        {
            return "Invalid " + (fieldLabels.get(key) || key) + ":";
        });

        SetStatus("Error: " + message + ". The previous trench is unchanged.", "error");
    }
}

function ResetFromPanel()
{
    ResetTerrain();
    SetStatus("No trench applied. The seabed is untouched.", "reset");
}

function CreateField(definition, parent)
{
    const label = document.createElement("label");
    label.className = "trench-field";

    const caption = document.createElement("span");
    caption.className = "trench-field-label";
    caption.textContent = definition.label;
    label.appendChild(caption);

    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "decimal";
    input.value = String(trenchDefaults[definition.key]);
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("aria-label", definition.label + " in " + definition.unit);
    label.appendChild(input);

    const unit = document.createElement("span");
    unit.className = "trench-field-unit";
    unit.textContent = definition.unit + " " + definition.range;
    label.appendChild(unit);

    parent.appendChild(label);
    inputs.set(definition.key, input);
}

export function Start()
{
    toggleButton = document.createElement("button");
    toggleButton.type = "button";
    toggleButton.className = "trench-toggle trench-toggle-active";
    toggleButton.textContent = "Seabed Trench";
    toggleButton.setAttribute("aria-expanded", "true");
    toggleButton.setAttribute("aria-controls", "trench-panel");
    toggleButton.onclick = TogglePanel;
    document.body.appendChild(toggleButton);

    panel = document.createElement("aside");
    panel.id = "trench-panel";
    panel.className = "trench-panel";
    panel.setAttribute("aria-label", "Seabed Trench controls");

    const header = document.createElement("header");
    header.className = "trench-header";

    const heading = document.createElement("div");
    const title = document.createElement("h2");
    title.textContent = "Seabed Trench";
    heading.appendChild(title);

    const subtitle = document.createElement("p");
    subtitle.textContent = "Flat-ceiling rectangular excavation";
    heading.appendChild(subtitle);
    header.appendChild(heading);

    const collapseButton = document.createElement("button");
    collapseButton.type = "button";
    collapseButton.className = "trench-collapse";
    collapseButton.textContent = "Hide";
    collapseButton.setAttribute("aria-label", "Hide seabed trench panel");
    collapseButton.onclick = function()
    {
        SetPanelVisible(false);
    };
    header.appendChild(collapseButton);
    panel.appendChild(header);

    const form = document.createElement("form");
    form.className = "trench-form";
    form.onsubmit = function(event)
    {
        event.preventDefault();
        ApplyFromPanel();
    };

    const grid = document.createElement("div");
    grid.className = "trench-grid";

    for (const definition of fieldDefinitions)
    {
        CreateField(definition, grid);
    }

    form.appendChild(grid);

    const hint = document.createElement("p");
    hint.className = "trench-hint";
    hint.textContent = "Depth is measured below the seabed at the trench center. Heading rotates the rectangle in the XZ plane.";
    form.appendChild(hint);

    const actions = document.createElement("div");
    actions.className = "trench-actions";

    const applyButton = document.createElement("button");
    applyButton.type = "submit";
    applyButton.className = "trench-apply";
    applyButton.textContent = "Apply Trench";
    actions.appendChild(applyButton);

    const resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.className = "trench-reset";
    resetButton.textContent = "Reset Terrain";
    resetButton.onclick = ResetFromPanel;
    actions.appendChild(resetButton);

    form.appendChild(actions);
    panel.appendChild(form);

    statusElement = document.createElement("div");
    statusElement.id = "trench-status";
    statusElement.className = "trench-status";
    statusElement.setAttribute("role", "status");
    statusElement.setAttribute("aria-live", "polite");
    panel.appendChild(statusElement);

    document.body.appendChild(panel);

    SetStatus("No trench applied. The seabed is untouched.", "");
}
