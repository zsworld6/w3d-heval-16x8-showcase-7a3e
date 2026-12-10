import { camera } from "./Scene.js";
import { ApplyTrench, GetTrenchState, ResetTerrain, SampleTerrainHeight, SampleTerrainNormal, worldHalfSize } from "../scene/SeaFloor.js";
import { FormatElevation, FormatValue, GetTrenchFields, GetTrenchFrame, IsInsideTrench, ParseTrenchInputs } from "./Trench.js";

const idleStatus = "No trench applied.";

let fields = null;
let panel = null;
let toggleButton = null;
let body = null;
let applyButton = null;
let resetButton = null;
let statusElement = null;
let errorElement = null;
let cameraElement = null;

const inputs = {};

let appliedParameters = null;
let lastResult = null;
let lastErrors = null;
let lastCameraText = "";

function IsTextEntry(target)
{
    return target && target.tagName === "INPUT";
}

// Keeps the mouse focused on the scene after a click, so the camera keys keep working.
function ReleaseFocus(event)
{
    if (event && event.detail > 0 && event.currentTarget && event.currentTarget.blur)
    {
        event.currentTarget.blur();
    }
}

function SetStatus(text, state)
{
    statusElement.textContent = text;
    panel.dataset.state = state;
}

function SetError(errors)
{
    lastErrors = errors && errors.length > 0 ? errors : null;

    for (let i = 0; i < fields.length; i++)
    {
        const input = inputs[fields[i].key];

        if (!input)
        {
            continue;
        }

        const invalid = lastErrors !== null && lastErrors.some(function(error) { return error.key === fields[i].key; });

        if (invalid)
        {
            input.setAttribute("aria-invalid", "true");
        }
        else
        {
            input.removeAttribute("aria-invalid");
        }
    }

    if (lastErrors !== null)
    {
        errorElement.textContent = "Invalid input, terrain unchanged - " + lastErrors.map(function(error) { return error.message; }).join(" ");
        errorElement.hidden = false;
        panel.dataset.error = "true";
    }
    else
    {
        errorElement.textContent = "";
        errorElement.hidden = true;
        panel.dataset.error = "false";
    }
}

function BuildStatus(parameters, result)
{
    const parts = [];

    for (let i = 0; i < fields.length; i++)
    {
        const field = fields[i];

        parts.push(field.label + ": " + FormatValue(parameters[field.key]) + " " + field.unit);
    }

    return "Trench applied - " + parts.join(", ") + ". Flat ceiling at " + FormatElevation(result.ceilingElevation) + " m, flat floor at " + FormatElevation(result.floorElevation) + " m, " + result.tiles + " tiles updated.";
}

// Validates every field first and only touches the terrain when all of them are valid, so an
// invalid input leaves the terrain, the normals, the applied parameters and the camera alone.
function ApplyValues(rawValues)
{
    const parsed = ParseTrenchInputs(rawValues, fields);

    if (!parsed.valid)
    {
        SetError(parsed.errors);

        return { applied: false, errors: parsed.errors };
    }

    const result = ApplyTrench(parsed.values);

    if (!result)
    {
        SetError([{ key: "", label: "Terrain", reason: "not-ready", message: "The terrain is not ready yet." }]);

        return { applied: false, errors: lastErrors };
    }

    appliedParameters = parsed.values;
    lastResult = result;

    SetError(null);
    SetStatus(BuildStatus(parsed.values, result), "applied");

    return { applied: true, result: result };
}

function ApplyFromInputs()
{
    const rawValues = {};

    for (let i = 0; i < fields.length; i++)
    {
        const input = inputs[fields[i].key];

        rawValues[fields[i].key] = input ? input.value : "";
    }

    return ApplyValues(rawValues);
}

function ResetFromPanel()
{
    const result = ResetTerrain();

    appliedParameters = null;
    lastResult = null;

    SetError(null);
    SetStatus(idleStatus, "idle");

    return result;
}

function IsExpanded()
{
    return toggleButton.getAttribute("aria-expanded") === "true";
}

function SetExpanded(value)
{
    toggleButton.setAttribute("aria-expanded", value ? "true" : "false");
    body.hidden = !value;
    panel.classList.toggle("collapsed", !value);
}

function UpdateCamera()
{
    if (!cameraElement)
    {
        return;
    }

    const text = "Camera at X " + Math.round(camera.position.x) + ", Z " + Math.round(camera.position.z) + ".";

    if (text !== lastCameraText)
    {
        cameraElement.textContent = text;
        lastCameraText = text;
    }
}

export function Start()
{
    panel = document.getElementById("trenchPanel");

    if (!panel)
    {
        return;
    }

    fields = GetTrenchFields(worldHalfSize);

    toggleButton = document.getElementById("trenchToggle");
    body = document.getElementById("trenchBody");
    applyButton = document.getElementById("trenchApply");
    resetButton = document.getElementById("trenchReset");
    statusElement = document.getElementById("trenchStatus");
    errorElement = document.getElementById("trenchError");
    cameraElement = document.getElementById("trenchCamera");

    for (let i = 0; i < fields.length; i++)
    {
        const input = panel.querySelector('[data-key="' + fields[i].key + '"]');

        inputs[fields[i].key] = input;

        if (input)
        {
            input.value = String(fields[i].defaultValue);
        }
    }

    toggleButton.onclick = function(event)
    {
        SetExpanded(!IsExpanded());
        ReleaseFocus(event);
    };

    applyButton.onclick = function(event)
    {
        ApplyFromInputs();
        ReleaseFocus(event);
    };

    resetButton.onclick = function(event)
    {
        ResetFromPanel();
        ReleaseFocus(event);
    };

    // Typing in a field must not fly the camera around or open the menu.
    panel.addEventListener("keydown", function(event)
    {
        if (IsTextEntry(event.target))
        {
            event.stopPropagation();
        }
    });

    SetExpanded(true);
    SetStatus(idleStatus, "idle");
    SetError(null);
    UpdateCamera();

    // Small read only handle used to verify the panel and the terrain from the console.
    window.seabedTrench =
    {
        getFields: function() { return fields; },
        getState: function()
        {
            return {
                applied: appliedParameters !== null,
                parameters: appliedParameters ? Object.assign({}, appliedParameters) : null,
                status: statusElement.textContent,
                errors: lastErrors ? lastErrors.map(function(error) { return error.message; }) : null,
                result: lastResult,
                terrain: GetTrenchState(),
                camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z }
            };
        },
        sampleHeight: function(worldX, worldZ) { return SampleTerrainHeight(worldX, worldZ); },
        sampleNormal: function(worldX, worldZ) { return SampleTerrainNormal(worldX, worldZ); },
        isInsideTrench: function(worldX, worldZ)
        {
            return appliedParameters !== null && IsInsideTrench(worldX, worldZ, appliedParameters, GetTrenchFrame(appliedParameters.heading));
        },
        apply: function(values) { return ApplyValues(values); },
        reset: function() { return ResetFromPanel(); }
    };
}

export function Update()
{
    UpdateCamera();
}
