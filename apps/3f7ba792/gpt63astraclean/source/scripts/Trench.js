import { SetTrench } from "../scene/SeaFloor.js";
import { camera } from "./Scene.js";

const coordinates = document.querySelectorAll("header output");

export function Update()
{
    coordinates.forEach((output, index) =>
    {
        const value = camera.position.getComponent(index).toFixed(1);
        if (output.value !== value) output.value = value;
    });
}

function DrawDiagram()
{
    const mesh = document.querySelector("#mesh");
    const points = [];
    const paths = [];
    for (let row = -10; row <= 10; row++)
    {
        const line = [];
        for (let column = -17; column <= 17; column++)
        {
            const inside = Math.abs(column) <= 9 && Math.abs(row) <= 3;
            const relief = Math.sin(column * .65 + row * .4) * 2 + Math.cos(row * .82 - column * .3) * 2.7;
            const horizontal = 150 + column * 7.2 + row * 6;
            const vertical = 55 - column * 1.65 + row * 2.8 + (inside ? 24 : relief);
            line.push(`${horizontal.toFixed(1)},${vertical.toFixed(1)}`);
        }
        if (points.length)
        {
            const previous = points.at(-1);
            const wall = row === -3 || row === 4;
            paths.push(`<path fill="url(#water)" d="M${line.join(' ')} ${[...previous].reverse().join(' ')}Z"/>`);
            paths.push(`<path d="${line.map((point, index) => `M${point}L${previous[index]}`).join('')}"/>`);
            if (wall) paths.push(`<path stroke="#82fff3" stroke-width="1.3" d="M${(row < 0 ? previous : line).slice(7, 28).join(' ')}"/>`);
        }
        points.push(line);
    }
    mesh.innerHTML = paths.join('');
}

export function Start()
{
    const form = document.querySelector("#trench");
    const toggle = document.querySelector("#toggle");
    const error = document.querySelector("#error");
    const status = document.querySelector("#status");
    DrawDiagram();
    toggle.onclick = () =>
    {
        form.hidden = !form.hidden;
        toggle.setAttribute("aria-expanded", String(!form.hidden));
    };

    function ClearError()
    {
        error.textContent = "";
        form.querySelector("[aria-invalid]")?.removeAttribute("aria-invalid");
    }

    form.onsubmit = event =>
    {
        event.preventDefault();
        ClearError();
        const parameters = {};
        for (const input of form.querySelectorAll("input"))
        {
            if (!input.validity.valid || !Number.isFinite(input.valueAsNumber))
            {
                const field = input.labels[0].firstChild.textContent;
                error.textContent = `${field}: enter a number from ${input.min} to ${input.max}.`;
                input.setAttribute("aria-invalid", "true");
                input.focus();
                return;
            }
            parameters[input.name] = input.valueAsNumber;
        }
        SetTrench(parameters);
        const { centerX, centerZ, length, width, depth, heading } = parameters;
        status.textContent = `Applied at X ${centerX}, Z ${centerZ} · ${length} × ${width} m · Depth ${depth} m · Heading ${heading}°`;
        status.className = "active";
    };
    form.onreset = () =>
    {
        ClearError();
        SetTrench(null);
        status.textContent = "No trench applied";
        status.className = "";
    };
    const fullscreen = document.querySelector("#fullscreen");
    fullscreen.hidden = !document.fullscreenEnabled;
    fullscreen.onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.body.requestFullscreen();
    document.addEventListener("pointerlockchange", () =>
    {
        document.querySelector("#look").lastChild.textContent = document.pointerLockElement ? "Esc to release" : "Click to look";
    });
}
