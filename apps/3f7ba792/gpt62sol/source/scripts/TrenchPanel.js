import { ApplyTrench, ResetTerrain, terrainRadius } from "../scene/SeaFloor.js";
import { camera } from "./Scene.js";

let coordinates;

export function Start()
{
    const panel = document.querySelector("#trench-panel");
    if (!panel) return;

    const toggle = document.querySelector("#trench-toggle");
    const form = document.querySelector("#trench-form");
    const error = document.querySelector("#trench-error");
    const status = document.querySelector("#trench-status");
    const statusTitle = status.querySelector("strong");
    const statusValues = status.querySelector("p");
    const fields = Array.from(form.querySelectorAll("input"));
    coordinates = document.querySelector("#camera-coordinates");

    for (const name of ["centerX", "centerZ"])
    {
        form.elements[name].min = -terrainRadius;
        form.elements[name].max = terrainRadius;
    }

    function SetOpen(open)
    {
        panel.hidden = !open;
        toggle.setAttribute("aria-expanded", String(open));
        if (!open) toggle.focus();
    }

    function ClearError()
    {
        const invalid = form.querySelector('[aria-invalid="true"]');
        invalid?.removeAttribute("aria-invalid");
        invalid?.removeAttribute("aria-errormessage");
        error.hidden = true;
        error.textContent = "";
    }

    function Reject(field, message)
    {
        error.hidden = false;
        error.textContent = `${field.labels[0].textContent}: ${message}`;
        field.setAttribute("aria-invalid", "true");
        field.setAttribute("aria-errormessage", error.id);
        field.focus();
    }

    toggle.addEventListener("click", () => SetOpen(panel.hidden));
    panel.querySelector(".panel-close").addEventListener("click", () => SetOpen(false));
    panel.addEventListener("keydown", event => {
        if (event.key === "Escape") SetOpen(false);
    });

    form.addEventListener("submit", event => {
        event.preventDefault();
        ClearError();
        const parameters = {};

        for (const field of fields)
        {
            const value = field.valueAsNumber;
            if (field.validity.badInput) return Reject(field, "enter a number.");
            if (field.value.trim() === "") return Reject(field, "a value is required.");
            if (!Number.isFinite(value)) return Reject(field, "enter a finite number.");
            if (value < Number(field.min) || value > Number(field.max))
            {
                return Reject(field, `enter a value from ${field.min} to ${field.max}.`);
            }
            parameters[field.name] = value;
        }

        ApplyTrench(parameters);
        status.setAttribute("data-applied", "");
        statusTitle.textContent = "Trench applied";
        const { centerX, centerZ, length, width, depth, heading } = parameters;
        statusValues.textContent = `X ${centerX} m · Z ${centerZ} m | ${length} × ${width} m | Depth ${depth} m · ${heading}°`;
    });

    form.querySelector(".reset-terrain").addEventListener("click", () => {
        ResetTerrain();
        ClearError();
        status.removeAttribute("data-applied");
        statusTitle.textContent = "Terrain untouched";
        statusValues.textContent = "No trench applied";
    });
}

export function Update()
{
    if (!coordinates) return;
    const { x, y, z } = camera.position;
    const text = `X ${Math.round(x)} · Y ${Math.round(y)} · Z ${Math.round(z)}`;
    if (coordinates.textContent !== text) coordinates.textContent = text;
}
