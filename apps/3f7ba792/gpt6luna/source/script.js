import * as TIME from "./scripts/Time.js";
import * as SCENE from "./scripts/Scene.js";
import * as INPUT from "./scripts/Input.js";
import * as CONTROL from "./scripts/Control.js";
import * as UI from "./scripts/UI.js";
import * as DEBUG from "./scripts/Debug.js";
import * as SeaFloor from "./scene/SeaFloor.js";
import * as SETTINGS from "./shaders/Settings.js"

TIME.Start();
SETTINGS.Start();
SCENE.Start();
INPUT.Start();
CONTROL.Start();
UI.Start();
StartTrenchPanel();
DEBUG.Start();

function StartTrenchPanel()
{
    const panel = document.createElement("section");
    panel.className = "trench-panel";
    panel.setAttribute("aria-label", "Seabed trench controls");
    panel.hidden = true;
    panel.innerHTML = `<header><div><span class="eyebrow">TERRAIN TOOL</span><h2>Seabed Trench</h2></div><button type="button" class="trench-close" aria-label="Close panel">×</button></header>
        <p class="panel-intro">Excavate a rectangular cut into the seabed.</p>
        <div class="trench-fields">
          <label>Center X <span>world units</span><input name="x" type="number" step="1" value="0"></label>
          <label>Center Z <span>world units</span><input name="z" type="number" step="1" value="0"></label>
          <label>Length <span>1–1024</span><input name="length" type="number" min="1" max="1024" step="1" value="120"></label>
          <label>Width <span>1–1024</span><input name="width" type="number" min="1" max="1024" step="1" value="36"></label>
          <label>Depth <span>1–500</span><input name="depth" type="number" min="1" max="500" step="1" value="24"></label>
          <label>Heading <span>0–360°</span><input name="heading" type="number" min="0" max="360" step="1" value="0"></label>
        </div>
        <div class="trench-actions"><button type="button" class="apply-trench">Apply Trench</button><button type="button" class="reset-terrain">Reset Terrain</button></div>
        <p class="trench-status" aria-live="polite">Terrain unchanged.</p>`;
    SCENE.body.appendChild(panel);
    const toggle = document.createElement("button");
    toggle.className = "trench-toggle";
    toggle.type = "button";
    toggle.textContent = "Seabed Trench";
    toggle.setAttribute("aria-expanded", "false");
    SCENE.body.appendChild(toggle);
    const close = panel.querySelector(".trench-close");
    const status = panel.querySelector(".trench-status");
    const fields = ["x", "z", "length", "width", "depth", "heading"];
    const specs = { x: [-512, 512], z: [-512, 512], length: [1, 1024], width: [1, 1024], depth: [1, 500], heading: [0, 360] };
    const setOpen = (open) => { panel.hidden = !open; toggle.setAttribute("aria-expanded", String(open)); };
    toggle.addEventListener("click", () => setOpen(panel.hidden));
    close.addEventListener("click", () => setOpen(false));
    panel.querySelector(".apply-trench").addEventListener("click", () => {
        const values = {};
        for (const name of fields)
        {
            const input = panel.querySelector(`[name="${name}"]`);
            const raw = input.value.trim();
            const value = Number(raw);
            if (raw === "" || !Number.isFinite(value) || value < specs[name][0] || value > specs[name][1])
            {
                const display = name === "x" ? "center X" : name === "z" ? "center Z" : name;
                status.className = "trench-status error";
                status.textContent = `Invalid ${display}: enter a number from ${specs[name][0]} to ${specs[name][1]}.`;
                input.focus();
                return;
            }
            values[name] = value;
        }
        SeaFloor.ApplyTrench(values);
        status.className = "trench-status applied";
        status.textContent = `Applied · Center (${values.x}, ${values.z}) · ${values.length} × ${values.width} · Depth ${values.depth} · Heading ${values.heading}°`;
    });
    panel.querySelector(".reset-terrain").addEventListener("click", () => {
        SeaFloor.ResetTerrain();
        status.className = "trench-status";
        status.textContent = "";
    });
}

requestAnimationFrame(UpdateFrame);

function UpdateFrame()
{
    DEBUG.Begin();

    TIME.Update();
    SCENE.Update();
    INPUT.Update();
    CONTROL.Update();
    UI.Update();
    DEBUG.Update();

    DEBUG.End();

    requestAnimationFrame(UpdateFrame);
}
