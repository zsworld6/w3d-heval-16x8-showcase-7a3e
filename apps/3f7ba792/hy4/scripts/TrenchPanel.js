import { body } from "./Scene.js";
import {
    ApplyTrench,
    IsInsideTrench,
    ResetTerrain,
    ValidateTrenchParameters,
    terrainInfo,
    trenchFields,
    trenchState
} from "../scene/SeaFloor.js";

const inputs = {};
let panel;
let toggle;
let status;
let statusValue;
let errorLine;
let miniStatus;
let chevron;
let root;

function FormatNumber(value)
{
    return String(Number(value.toFixed(3)));
}

function FormatParameters(parameters)
{
    return "Center X " + FormatNumber(parameters.centerX) + " m, Center Z " + FormatNumber(parameters.centerZ) + " m, Length " + FormatNumber(parameters.length) + " m, Width " + FormatNumber(parameters.width) + " m, Depth " + FormatNumber(parameters.depth) + " m, Heading " + FormatNumber(parameters.heading) + "°";
}

function SetStatusData(parameters)
{
    for (let i = 0; i < trenchFields.length; i++)
    {
        let field = trenchFields[i];

        if (parameters)
        {
            status.dataset[field.key] = String(parameters[field.key]);
        }
        else
        {
            delete status.dataset[field.key];
        }
    }

    status.dataset.values = parameters ? JSON.stringify(parameters) : "";
}

function ClearInvalid()
{
    for (let i = 0; i < trenchFields.length; i++)
    {
        let input = inputs[trenchFields[i].key];
        input.classList.remove("invalid");
        input.removeAttribute("aria-invalid");
    }

    errorLine.hidden = true;
    errorLine.textContent = "";
    delete status.dataset.invalidField;
    delete status.dataset.invalidFields;
    delete status.dataset.error;
}

function ShowErrors(errors)
{
    let messages = new Array();
    ClearInvalid();

    for (let i = 0; i < errors.length; i++)
    {
        let error = errors[i];
        let input = inputs[error.field];
        input.classList.add("invalid");
        input.setAttribute("aria-invalid", "true");
        messages.push(error.message);
    }

    errorLine.textContent = messages.join(" ");
    errorLine.hidden = false;
    status.dataset.state = "error";
    status.dataset.invalidField = errors[0].field;
    status.dataset.invalidFields = errors.map(function(error) { return error.field; }).join(",");
    status.dataset.error = messages.join(" ");

    return { applied: false, errors, message: messages.join(" ") };
}

function Apply(values)
{
    if (values)
    {
        for (let i = 0; i < trenchFields.length; i++)
        {
            let field = trenchFields[i];

            if (Object.prototype.hasOwnProperty.call(values, field.key))
            {
                inputs[field.key].value = values[field.key] == null ? "" : String(values[field.key]);
            }
        }
    }

    let raw = {};
    for (let i = 0; i < trenchFields.length; i++)
    {
        raw[trenchFields[i].key] = inputs[trenchFields[i].key].value;
    }

    let result = ApplyTrench(raw);
    if (!result.applied)
    {
        return ShowErrors(result.validation.errors);
    }

    ClearInvalid();
    let description = FormatParameters(result.parameters);
    statusValue.textContent = "Applied trench — " + description;
    miniStatus.textContent = "Trench applied · L " + FormatNumber(result.parameters.length) + " · W " + FormatNumber(result.parameters.width) + " · D " + FormatNumber(result.parameters.depth) + " · " + FormatNumber(result.parameters.heading) + "°";
    status.dataset.state = "applied";
    status.dataset.applied = "true";
    status.dataset.ceilingY = String(result.ceilingY);
    status.dataset.floorY = String(result.ceilingY);
    SetStatusData(result.parameters);
    root.dataset.applied = "true";

    return result;
}

function Reset()
{
    let result = ResetTerrain();
    ClearInvalid();
    statusValue.textContent = "No trench applied";
    miniStatus.textContent = "No trench applied";
    status.dataset.state = "idle";
    status.dataset.applied = "false";
    delete status.dataset.ceilingY;
    delete status.dataset.floorY;
    SetStatusData(null);
    root.dataset.applied = "false";

    return result;
}

function SetPanelOpen(open)
{
    panel.hidden = !open;
    root.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", (open ? "Hide" : "Show") + " Seabed Trench panel");
    chevron.textContent = open ? "−" : "+";
}

function TogglePanel()
{
    SetPanelOpen(panel.hidden);
}

function GetState()
{
    return {
        applied: trenchState.applied,
        parameters: trenchState.parameters ? Object.assign({}, trenchState.parameters) : null,
        ceilingY: trenchState.ceilingY,
        floorY: trenchState.floorY,
        affectedTiles: new Array(...trenchState.affectedTiles),
        version: trenchState.version,
        panelOpen: !panel.hidden
    };
}

export const trenchPanel = {
    apply: Apply,
    reset: Reset,
    validate: ValidateTrenchParameters,
    isInsideTrench: IsInsideTrench,
    open: function() { SetPanelOpen(true); },
    close: function() { SetPanelOpen(false); },
    toggle: TogglePanel,
    getState: GetState,
    fields: trenchFields,
    terrainInfo
};

export function Start()
{
    root = document.createElement("section");
    root.id = "trench-ui";
    root.className = "trench-ui";
    root.dataset.panel = "seabed-trench";
    root.dataset.applied = "false";
    body.appendChild(root);

    toggle = document.createElement("button");
    toggle.type = "button";
    toggle.id = "trench-toggle";
    toggle.className = "trench-toggle";
    toggle.dataset.action = "toggle-trench-panel";
    toggle.dataset.testid = "trench-toggle";
    toggle.setAttribute("aria-controls", "trench-panel");

    let icon = document.createElement("span");
    icon.className = "trench-toggle-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "▤";

    let toggleText = document.createElement("span");
    toggleText.textContent = "Seabed Trench";

    chevron = document.createElement("span");
    chevron.className = "trench-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "+";

    toggle.appendChild(icon);
    toggle.appendChild(toggleText);
    toggle.appendChild(chevron);
    root.appendChild(toggle);

    miniStatus = document.createElement("div");
    miniStatus.id = "trench-mini-status";
    miniStatus.className = "trench-mini-status";
    miniStatus.dataset.testid = "trench-mini-status";
    miniStatus.textContent = "No trench applied";
    root.appendChild(miniStatus);

    panel = document.createElement("div");
    panel.id = "trench-panel";
    panel.className = "trench-panel";
    panel.dataset.testid = "trench-panel";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-labelledby", "trench-title");
    panel.hidden = true;
    root.appendChild(panel);

    let header = document.createElement("div");
    header.className = "trench-header";
    panel.appendChild(header);

    let title = document.createElement("h2");
    title.id = "trench-title";
    title.textContent = "Seabed Trench";
    header.appendChild(title);

    let badge = document.createElement("span");
    badge.className = "trench-badge";
    badge.textContent = "TERRAIN EDIT";
    header.appendChild(badge);

    let hint = document.createElement("p");
    hint.className = "trench-hint";
    hint.textContent = "Flat ceiling set depth below the untouched center height; only terrain above it is excavated. Heading 0° aligns length with +X.";
    panel.appendChild(hint);

    let grid = document.createElement("div");
    grid.className = "trench-grid";
    panel.appendChild(grid);

    for (let i = 0; i < trenchFields.length; i++)
    {
        let field = trenchFields[i];
        let wrapper = document.createElement("div");
        wrapper.className = "trench-field";
        grid.appendChild(wrapper);

        let label = document.createElement("label");
        label.htmlFor = field.id;
        label.textContent = field.label;
        wrapper.appendChild(label);

        let input = document.createElement("input");
        input.type = "text";
        input.id = field.id;
        input.name = field.key;
        input.value = field.value;
        input.inputMode = "decimal";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.dataset.field = field.key;
        input.dataset.testid = field.id;
        input.dataset.min = String(field.min);
        input.dataset.max = String(field.max);
        input.dataset.unit = field.unit;
        input.setAttribute("min", String(field.min));
        input.setAttribute("max", String(field.max));
        input.setAttribute("aria-label", field.label + " from " + field.min + " to " + field.max + field.unit);
        wrapper.appendChild(input);

        let range = document.createElement("span");
        range.className = "trench-range";
        range.textContent = field.min + " to " + field.max + field.unit;
        wrapper.appendChild(range);

        input.addEventListener("input", function()
        {
            input.classList.remove("invalid");
            input.removeAttribute("aria-invalid");
        });

        inputs[field.key] = input;
    }

    let actions = document.createElement("div");
    actions.className = "trench-actions";
    panel.appendChild(actions);

    let applyButton = document.createElement("button");
    applyButton.type = "button";
    applyButton.id = "apply-trench";
    applyButton.className = "trench-apply";
    applyButton.dataset.testid = "apply-trench";
    applyButton.textContent = "Apply Trench";
    actions.appendChild(applyButton);

    let resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.id = "reset-terrain";
    resetButton.className = "trench-reset";
    resetButton.dataset.testid = "reset-terrain";
    resetButton.textContent = "Reset Terrain";
    actions.appendChild(resetButton);

    status = document.createElement("div");
    status.id = "trench-status";
    status.className = "trench-status";
    status.dataset.testid = "trench-status";
    status.dataset.state = "idle";
    status.dataset.applied = "false";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    panel.appendChild(status);

    let statusLabel = document.createElement("span");
    statusLabel.className = "trench-status-label";
    statusLabel.textContent = "Status";
    status.appendChild(statusLabel);

    statusValue = document.createElement("div");
    statusValue.id = "trench-status-value";
    statusValue.className = "trench-status-value";
    statusValue.dataset.testid = "trench-status-value";
    statusValue.textContent = "No trench applied";
    status.appendChild(statusValue);

    errorLine = document.createElement("div");
    errorLine.id = "trench-error";
    errorLine.className = "trench-error";
    errorLine.dataset.testid = "trench-error";
    errorLine.hidden = true;
    status.appendChild(errorLine);

    toggle.addEventListener("click", TogglePanel);
    applyButton.addEventListener("click", function() { Apply(); });
    resetButton.addEventListener("click", function() { Reset(); });

    root.addEventListener("keydown", function(event)
    {
        event.stopPropagation();

        if (event.key == "Enter" && event.target instanceof HTMLInputElement)
        {
            event.preventDefault();
            Apply();
        }
    });
    root.addEventListener("keyup", function(event) { event.stopPropagation(); });
    root.addEventListener("pointerdown", function(event) { event.stopPropagation(); });
    root.addEventListener("pointerup", function(event) { event.stopPropagation(); });
    root.addEventListener("pointermove", function(event) { event.stopPropagation(); });
    root.addEventListener("click", function(event) { event.stopPropagation(); });

    SetPanelOpen(false);
    SetStatusData(null);

    window.__seabedTrench = trenchPanel;
}
