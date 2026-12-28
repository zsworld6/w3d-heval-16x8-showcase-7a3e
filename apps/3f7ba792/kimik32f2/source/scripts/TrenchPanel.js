import {
    ApplyTrench,
    GetTrenchState,
    OnTrenchStateChange,
    ResetTerrain,
    TRENCH_FIELDS,
    TRENCH_LIMITS,
    ValidateTrenchParameters,
} from "../scene/SeaFloor.js";

const inputs = {};
let root = null;
let toggleButton = null;
let panel = null;
let statusElement = null;
let appliedDetails = null;
let started = false;

function SetPanelOpen(open)
{
    if (!panel || !toggleButton) return;
    panel.hidden = !open;
    toggleButton.setAttribute("aria-expanded", String(open));
    toggleButton.dataset.open = String(open);
    if (root)
    {
        root.classList.toggle("is-open", open);
    }
}

export function OpenPanel()
{
    SetPanelOpen(true);
}

export function ClosePanel()
{
    SetPanelOpen(false);
}

export function TogglePanel()
{
    if (panel) SetPanelOpen(panel.hidden);
}

export function IsPanelOpen()
{
    return panel ? !panel.hidden : false;
}

function ClearInvalidMarkers()
{
    for (const field of TRENCH_FIELDS)
    {
        const input = inputs[field.key];
        input.removeAttribute("aria-invalid");
        input.classList.remove("is-invalid");
    }
}

function ShowApplied(event)
{
    ClearInvalidMarkers();
    const d = event.display;
    statusElement.dataset.state = "applied";
    statusElement.textContent =
        `Applied trench — Center X: ${d.centerX} m, Center Z: ${d.centerZ} m, ` +
        `Length: ${d.length} m, Width: ${d.width} m, Depth: ${d.depth} m, Heading: ${d.heading}°.`;
    statusElement.dataset.ceilingY = String(event.ceilingY);
    statusElement.dataset.revision = String(event.revision);

    appliedDetails.hidden = false;
    appliedDetails.textContent =
        `Flat ceiling ${event.ceilingY.toFixed(2)} m · ${event.loweredVertices} lowered grid vertices · ${event.updatedTiles} tiles synced`;
}

function ShowReset()
{
    ClearInvalidMarkers();
    statusElement.dataset.state = "idle";
    statusElement.textContent = "Ready — original terrain.";
    delete statusElement.dataset.ceilingY;
    delete statusElement.dataset.field;
    statusElement.dataset.revision = String(GetTrenchState().revision);

    appliedDetails.hidden = true;
    appliedDetails.textContent = "";
}

function ShowError(error)
{
    ClearInvalidMarkers();
    statusElement.dataset.state = "error";
    statusElement.dataset.field = error.field || "";
    statusElement.textContent = error.message || `Error: invalid ${error.fieldLabel || "input"}. Terrain unchanged.`;

    if (error.field && inputs[error.field])
    {
        const input = inputs[error.field];
        input.setAttribute("aria-invalid", "true");
        input.classList.add("is-invalid");
        input.focus({ preventScroll: true });
    }
}

function ExecuteApply(values)
{
    const result = ApplyTrench(values);
    if (!result.ok)
    {
        ShowError(result);
    }
    return result;
}

function ExecuteReset()
{
    return ResetTerrain();
}

function ReadInputs()
{
    const values = {};
    for (const field of TRENCH_FIELDS)
    {
        values[field.key] = inputs[field.key].value;
    }
    return values;
}

function BuildField(field)
{
    const wrapper = document.createElement("div");
    wrapper.className = "trench-field";

    const label = document.createElement("label");
    label.htmlFor = field.inputId;
    label.textContent = field.label;
    wrapper.appendChild(label);

    const input = document.createElement("input");
    input.id = field.inputId;
    input.name = field.key;
    input.type = "text";
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = String(field.defaultValue);
    input.min = String(field.min);
    input.max = String(field.max);
    input.step = "any";
    input.placeholder = field.label;
    input.dataset.field = field.key;
    input.dataset.testid = field.inputId;
    const hintId = `${field.inputId}-hint`;
    input.setAttribute("aria-describedby", hintId);
    wrapper.appendChild(input);

    const hint = document.createElement("small");
    hint.id = hintId;
    hint.className = "trench-hint";
    hint.textContent = `${field.min} to ${field.max}${field.unit === "°" ? "°" : " m"}`;
    wrapper.appendChild(hint);

    inputs[field.key] = input;
    return wrapper;
}

export function Start()
{
    if (started) return;
    started = true;

    root = document.createElement("div");
    root.id = "trench-ui";
    root.className = "trench-ui";
    document.body.appendChild(root);

    toggleButton = document.createElement("button");
    toggleButton.type = "button";
    toggleButton.id = "trench-panel-toggle";
    toggleButton.className = "trench-toggle";
    toggleButton.dataset.testid = "trench-panel-toggle";
    toggleButton.setAttribute("aria-controls", "trench-panel");
    toggleButton.setAttribute("aria-expanded", "true");
    toggleButton.title = "Show or hide the Seabed Trench panel";
    toggleButton.textContent = "Seabed Trench";
    root.appendChild(toggleButton);

    panel = document.createElement("section");
    panel.id = "trench-panel";
    panel.className = "trench-panel";
    panel.dataset.testid = "trench-panel";
    panel.setAttribute("aria-label", "Seabed Trench");
    root.appendChild(panel);

    const header = document.createElement("div");
    header.className = "trench-header";
    const title = document.createElement("h2");
    title.textContent = "Seabed Trench";
    header.appendChild(title);
    const subtitle = document.createElement("span");
    subtitle.className = "trench-subtitle";
    subtitle.textContent = "Parametric excavation";
    header.appendChild(subtitle);
    panel.appendChild(header);

    const fields = document.createElement("div");
    fields.className = "trench-fields";
    for (const field of TRENCH_FIELDS)
    {
        fields.appendChild(BuildField(field));
    }
    panel.appendChild(fields);

    const note = document.createElement("p");
    note.className = "trench-note";
    note.textContent = "Depth is cut below the untouched seabed at center X/Z. Heading rotates length around Y.";
    panel.appendChild(note);

    const actions = document.createElement("div");
    actions.className = "trench-actions";

    const applyButton = document.createElement("button");
    applyButton.type = "button";
    applyButton.id = "apply-trench";
    applyButton.className = "trench-apply";
    applyButton.dataset.testid = "apply-trench";
    applyButton.textContent = "Apply Trench";
    applyButton.addEventListener("click", () =>
    {
        ExecuteApply(ReadInputs());
    });
    actions.appendChild(applyButton);

    const resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.id = "reset-terrain";
    resetButton.className = "trench-reset";
    resetButton.dataset.testid = "reset-terrain";
    resetButton.textContent = "Reset Terrain";
    resetButton.addEventListener("click", () =>
    {
        ExecuteReset();
    });
    actions.appendChild(resetButton);
    panel.appendChild(actions);

    statusElement = document.createElement("div");
    statusElement.id = "trench-status";
    statusElement.className = "trench-status status";
    statusElement.dataset.testid = "trench-status";
    statusElement.dataset.state = "idle";
    statusElement.setAttribute("role", "status");
    statusElement.setAttribute("aria-live", "polite");
    statusElement.textContent = "Ready — original terrain.";
    panel.appendChild(statusElement);

    appliedDetails = document.createElement("div");
    appliedDetails.id = "trench-applied-details";
    appliedDetails.className = "trench-applied-details";
    appliedDetails.hidden = true;
    panel.appendChild(appliedDetails);

    SetPanelOpen(true);

    OnTrenchStateChange(event =>
    {
        if (event.type === "apply")
        {
            ShowApplied(event);
        }
        else if (event.type === "reset")
        {
            ShowReset();
        }
    });

    toggleButton.addEventListener("click", () =>
    {
        TogglePanel();
    });

    root.addEventListener("pointerdown", event =>
    {
        event.stopPropagation();
    });

    root.addEventListener("mousedown", event =>
    {
        event.stopPropagation();
    });

    root.addEventListener("keydown", event =>
    {
        if (event.key === "Escape")
        {
            event.preventDefault();
            event.stopPropagation();
            SetPanelOpen(false);
            toggleButton.focus({ preventScroll: true });
            return;
        }

        if (event.key === "Enter" && event.target && event.target.tagName === "INPUT")
        {
            event.preventDefault();
            event.stopPropagation();
            ExecuteApply(ReadInputs());
            return;
        }

        event.stopPropagation();
    });

    root.addEventListener("keyup", event =>
    {
        event.stopPropagation();
    });

    window.SeabedTrench = {
        apply: values => ExecuteApply(values || {}),
        reset: () => ExecuteReset(),
        getState: () => GetTrenchState(),
        validate: values => ValidateTrenchParameters(values || {}),
        limits: TRENCH_LIMITS,
        openPanel: OpenPanel,
        closePanel: ClosePanel,
        togglePanel: TogglePanel,
        isPanelOpen: IsPanelOpen,
        elements: {
            root,
            toggle: toggleButton,
            panel,
            status: statusElement,
            applyButton,
            resetButton,
            inputs: { ...inputs },
        },
    };
}
