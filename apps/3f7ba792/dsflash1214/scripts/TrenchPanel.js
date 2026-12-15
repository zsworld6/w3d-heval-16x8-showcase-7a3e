import * as SeaFloor from "../scene/SeaFloor.js";

const FIELD_CONFIG =
[
    { key: "centerX", id: "trench-center-x", label: "Center X", unit: "m", min: SeaFloor.terrainBounds.minX, max: SeaFloor.terrainBounds.maxX, defaultValue: "0", placeholder: "0", title: "Center X coordinate in meters" },
    { key: "centerZ", id: "trench-center-z", label: "Center Z", unit: "m", min: SeaFloor.terrainBounds.minZ, max: SeaFloor.terrainBounds.maxZ, defaultValue: "0", placeholder: "0", title: "Center Z coordinate in meters" },
    { key: "length", id: "trench-length", label: "Length", unit: "m", min: 0.1, max: 512, defaultValue: "80", placeholder: "80", title: "Trench length in meters (rotated by heading)" },
    { key: "width", id: "trench-width", label: "Width", unit: "m", min: 0.1, max: 512, defaultValue: "36", placeholder: "36", title: "Trench width in meters (rotated by heading)" },
    { key: "depth", id: "trench-depth", label: "Depth", unit: "m", min: 0.1, max: 300, defaultValue: "24", placeholder: "24", title: "Excavation depth below the original seabed at center" },
    { key: "heading", id: "trench-heading", label: "Heading", unit: "°", min: 0, max: 360, defaultValue: "0", placeholder: "0", title: "Rotation in degrees (0 = length along X, 90 = length along Z)" }
];

const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function FormatNumber(value)
{
    return String(value);
}

function FormatBound(value)
{
    return Number.isInteger(value) ? String(value) : String(value);
}

function RangeText(field)
{
    return field.unit === "°" ? `${FormatBound(field.min)} to ${FormatBound(field.max)}°` : `${FormatBound(field.min)} to ${FormatBound(field.max)} ${field.unit}`;
}

function ParseField(field, rawValue)
{
    const text = rawValue.trim();

    if (text.length === 0)
    {
        return { valid: false, message: `${field.label} cannot be empty.` };
    }

    if (!NUMBER_PATTERN.test(text))
    {
        return { valid: false, message: `${field.label} must be a number.` };
    }

    const value = Number(text);

    if (!Number.isFinite(value))
    {
        return { valid: false, message: `${field.label} must be a finite number.` };
    }

    if (value < field.min || value > field.max)
    {
        return { valid: false, message: `${field.label} is out of range (${RangeText(field)}).` };
    }

    return { valid: true, value };
}

export function ValidateTrenchValues(rawValues)
{
    const values = {};
    const errors = [];

    for (let i = 0; i < FIELD_CONFIG.length; i++)
    {
        const field = FIELD_CONFIG[i];
        const result = ParseField(field, String(rawValues[field.key] ?? ""));

        if (!result.valid)
        {
            errors.push(result.message);
        }
        else
        {
            values[field.key] = result.value;
        }
    }

    return { valid: errors.length === 0, values, errors };
}

export function Start()
{
    if (document.getElementById("trench-panel"))
    {
        return document.getElementById("trench-panel");
    }

    const panel = document.createElement("aside");
    panel.id = "trench-panel";
    panel.setAttribute("aria-label", "Seabed Trench controls");
    panel.dataset.state = "idle";

    const toggleButton = document.createElement("button");
    toggleButton.type = "button";
    toggleButton.id = "trench-panel-toggle";
    toggleButton.className = "trench-toggle";
    toggleButton.setAttribute("aria-expanded", "true");
    toggleButton.setAttribute("aria-controls", "trench-panel-body");

    const toggleText = document.createElement("span");
    toggleText.className = "trench-toggle-text";
    toggleText.textContent = "Seabed Trench";

    const chevron = document.createElement("span");
    chevron.className = "trench-chevron";
    chevron.setAttribute("aria-hidden", "true");

    toggleButton.append(toggleText, chevron);

    const panelBody = document.createElement("div");
    panelBody.id = "trench-panel-body";
    panelBody.className = "trench-body";

    const form = document.createElement("form");
    form.id = "trench-form";
    form.noValidate = true;

    const fieldGrid = document.createElement("div");
    fieldGrid.className = "trench-fields";
    const inputs = {};

    for (let i = 0; i < FIELD_CONFIG.length; i++)
    {
        const field = FIELD_CONFIG[i];
        const label = document.createElement("label");
        label.className = "trench-field";
        label.htmlFor = field.id;

        const fieldHeader = document.createElement("span");
        fieldHeader.className = "trench-field-header";

        const fieldName = document.createElement("span");
        fieldName.className = "trench-field-name";
        fieldName.textContent = field.label;

        const fieldUnit = document.createElement("span");
        fieldUnit.className = "trench-field-unit";
        fieldUnit.textContent = field.unit;
        fieldUnit.setAttribute("aria-hidden", "true");

        fieldHeader.append(fieldName, fieldUnit);

        const input = document.createElement("input");
        input.id = field.id;
        input.name = field.key;
        input.type = "text";
        input.inputMode = "decimal";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.value = field.defaultValue;
        input.placeholder = field.placeholder;
        input.title = field.title;
        input.setAttribute("aria-label", field.label);
        input.setAttribute("aria-describedby", "trench-hint");

        input.addEventListener("input", function()
        {
            input.classList.remove("invalid");
            input.removeAttribute("aria-invalid");
        });

        label.append(fieldHeader, input);
        fieldGrid.appendChild(label);
        inputs[field.key] = input;
    }

    const actions = document.createElement("div");
    actions.className = "trench-actions";

    const applyButton = document.createElement("button");
    applyButton.type = "submit";
    applyButton.id = "trench-apply";
    applyButton.className = "trench-button trench-apply";
    applyButton.textContent = "Apply Trench";

    const resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.id = "trench-reset";
    resetButton.className = "trench-button trench-reset";
    resetButton.textContent = "Reset Terrain";

    actions.append(applyButton, resetButton);

    const hint = document.createElement("div");
    hint.id = "trench-hint";
    hint.className = "trench-hint";
    hint.textContent = "Center X/Z: " + RangeText(FIELD_CONFIG[0]) + " · Length/Width: " + RangeText(FIELD_CONFIG[2]) + " · Depth: " + RangeText(FIELD_CONFIG[4]) + " · Heading: " + RangeText(FIELD_CONFIG[5]);

    const statusBox = document.createElement("div");
    statusBox.id = "trench-status-box";
    statusBox.className = "trench-status-box";

    const statusLabel = document.createElement("div");
    statusLabel.className = "trench-status-label";
    statusLabel.textContent = "Status";

    const statusElement = document.createElement("div");
    statusElement.id = "trench-status";
    statusElement.className = "trench-status";
    statusElement.setAttribute("role", "status");
    statusElement.setAttribute("aria-live", "polite");
    statusElement.textContent = "No trench applied.";

    const errorElement = document.createElement("div");
    errorElement.id = "trench-error";
    errorElement.className = "trench-error";
    errorElement.setAttribute("role", "alert");
    errorElement.setAttribute("aria-live", "assertive");
    errorElement.hidden = true;

    statusBox.append(statusLabel, statusElement, errorElement);

    function ClearError()
    {
        errorElement.textContent = "";
        errorElement.hidden = true;
        statusBox.classList.remove("has-error");
    }

    function ShowError(message)
    {
        errorElement.textContent = message;
        errorElement.hidden = false;
        statusBox.classList.add("has-error");
    }

    function ClearInvalidFields()
    {
        for (let i = 0; i < FIELD_CONFIG.length; i++)
        {
            inputs[FIELD_CONFIG[i].key].classList.remove("invalid");
            inputs[FIELD_CONFIG[i].key].removeAttribute("aria-invalid");
        }
    }

    function ApplyTrench()
    {
        const rawValues = {};

        for (let i = 0; i < FIELD_CONFIG.length; i++)
        {
            const field = FIELD_CONFIG[i];
            rawValues[field.key] = inputs[field.key].value;
        }

        const validation = ValidateTrenchValues(rawValues);

        if (!validation.valid)
        {
            for (let i = 0; i < FIELD_CONFIG.length; i++)
            {
                const field = FIELD_CONFIG[i];
                const result = ParseField(field, rawValues[field.key]);
                const input = inputs[field.key];

                if (!result.valid)
                {
                    input.classList.add("invalid");
                    input.setAttribute("aria-invalid", "true");
                }
                else
                {
                    input.classList.remove("invalid");
                    input.removeAttribute("aria-invalid");
                }
            }

            ShowError("Cannot apply trench. " + validation.errors.join(" ") + " No changes were made.");
            return;
        }

        ClearInvalidFields();
        SeaFloor.ApplyTrench(validation.values);
        ClearError();

        const applied = validation.values;
        statusElement.textContent = "Applied: Center X " + FormatNumber(applied.centerX) + " m, Center Z " + FormatNumber(applied.centerZ) + " m, Length " + FormatNumber(applied.length) + " m, Width " + FormatNumber(applied.width) + " m, Depth " + FormatNumber(applied.depth) + " m, Heading " + FormatNumber(applied.heading) + "°.";
        panel.dataset.state = "applied";
    }

    function ResetTerrain()
    {
        SeaFloor.ResetTerrain();
        ClearInvalidFields();
        ClearError();
        statusElement.textContent = "No trench applied.";
        panel.dataset.state = "idle";
    }

    form.addEventListener("submit", function(event)
    {
        event.preventDefault();
        ApplyTrench();
    });

    resetButton.addEventListener("click", ResetTerrain);

    toggleButton.addEventListener("click", function()
    {
        const expanded = toggleButton.getAttribute("aria-expanded") === "true";
        toggleButton.setAttribute("aria-expanded", String(!expanded));
        panel.classList.toggle("collapsed", expanded);
    });

    form.append(fieldGrid, actions, hint, statusBox);
    panelBody.appendChild(form);
    panel.append(toggleButton, panelBody);
    document.body.appendChild(panel);

    const menuOverlay = document.querySelector("overlay");
    if (menuOverlay)
    {
        const syncWithMenu = function()
        {
            panel.classList.toggle("menu-open", !menuOverlay.classList.contains("hidden"));
        };

        new MutationObserver(syncWithMenu).observe(menuOverlay, { attributes: true, attributeFilter: ["class"] });
        syncWithMenu();
    }

    return panel;
}
