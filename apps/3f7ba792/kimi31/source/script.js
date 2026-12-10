import * as TIME from "./scripts/Time.js";
import * as SCENE from "./scripts/Scene.js";
import * as INPUT from "./scripts/Input.js";
import * as CONTROL from "./scripts/Control.js";
import * as UI from "./scripts/UI.js";
import * as DEBUG from "./scripts/Debug.js";
import * as TRENCH_PANEL from "./scripts/TrenchPanel.js";
import * as SETTINGS from "./shaders/Settings.js"

TIME.Start();
SETTINGS.Start();
TRENCH_PANEL.Start();

setTimeout(StartScene, 0);

function StartScene()
{
    SCENE.Start();
    INPUT.Start();
    CONTROL.Start();
    UI.Start();
    DEBUG.Start();
    TRENCH_PANEL.SetReady();

    requestAnimationFrame(UpdateFrame);
}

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
