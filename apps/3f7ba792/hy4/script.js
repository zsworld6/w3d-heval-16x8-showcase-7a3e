import * as THREE from "three";
import * as TIME from "./scripts/Time.js";
import * as SCENE from "./scripts/Scene.js";
import * as INPUT from "./scripts/Input.js";
import * as CONTROL from "./scripts/Control.js";
import * as UI from "./scripts/UI.js";
import * as DEBUG from "./scripts/Debug.js";
import * as TRENCH_PANEL from "./scripts/TrenchPanel.js";
import * as OCEAN from "./scene/Ocean.js";
import * as BLOCKS from "./scene/Blocks.js";
import * as SEA_FLOOR from "./scene/SeaFloor.js";
import * as SETTINGS from "./shaders/Settings.js"

TIME.Start();
SETTINGS.Start();
SCENE.Start();
INPUT.Start();
CONTROL.Start();
UI.Start();
TRENCH_PANEL.Start();
DEBUG.Start();

window.__oceanDemo =
{
    THREE,
    scene: SCENE.scene,
    camera: SCENE.camera,
    renderer: SCENE.renderer,
    seaFloor: SEA_FLOOR,
    ocean: OCEAN,
    blocks: BLOCKS,
    trenchPanel: TRENCH_PANEL.trenchPanel,
    ui: UI
};
window.__seabedTrench = TRENCH_PANEL.trenchPanel;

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
