import * as TIME from "./scripts/Time.js";
import * as SCENE from "./scripts/Scene.js";
import * as INPUT from "./scripts/Input.js";
import * as CONTROL from "./scripts/Control.js";
import * as UI from "./scripts/UI.js";
import * as DEBUG from "./scripts/Debug.js";
import * as SETTINGS from "./shaders/Settings.js"
import * as TRENCH from "./scripts/Trench.js";

TIME.Start();
SETTINGS.Start();
SCENE.Start();
INPUT.Start();
CONTROL.Start();
UI.Start();
DEBUG.Start();
if (document.querySelector("#trench")) TRENCH.Start();

requestAnimationFrame(UpdateFrame);

function UpdateFrame()
{
    DEBUG.Begin();

    TIME.Update();
    INPUT.Update();
    CONTROL.Update();
    SCENE.Update();
    UI.Update();
    TRENCH.Update();
    DEBUG.Update();

    DEBUG.End();

    requestAnimationFrame(UpdateFrame);
}
