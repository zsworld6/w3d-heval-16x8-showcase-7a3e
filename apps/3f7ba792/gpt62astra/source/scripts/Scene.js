import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import * as Skybox from "../scene/Skybox.js";
import * as Ocean from "../scene/Ocean.js";
import * as SeaFloor from "../scene/SeaFloor.js";
import * as Blocks from "../scene/Blocks.js";
import { axes } from "./Debug.js";

export const body = document.createElement("div");

export const renderer = new WebGLRenderer();
export const scene = new Scene();
export const camera = new PerspectiveCamera();
export const staticCamera = new PerspectiveCamera();

export const cameraRight = new Vector3();
export const cameraUp = new Vector3();
export const cameraForward = new Vector3();

export function UpdateCameraRotation()
{
    cameraRight.copy(new Vector3(1, 0, 0).applyQuaternion(camera.quaternion));
    cameraUp.copy(new Vector3(0, 1, 0).applyQuaternion(camera.quaternion));
    cameraForward.copy(new Vector3(0, 0, -1).applyQuaternion(camera.quaternion));
}

export let resMult = 1;
export function SetResolution(value)
{
    resMult = value;
    const width = body.clientWidth, height = body.clientHeight;
    renderer.setSize(Math.max(1, width * value), Math.max(1, height * value), false);
    camera.aspect = staticCamera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    staticCamera.updateProjectionMatrix();
}

export let fov = 70;
export function SetFOV(value)
{
    fov = value;
    camera.fov = value;
    camera.updateProjectionMatrix();
}

export let antialias = false;
export function SetAntialias(value)
{
    antialias = value;
    renderer.antialias = antialias;
}

export function Start()
{
    const viewport = document.querySelector('#viewport') || document.body;
    viewport.appendChild(body);
    body.className = 'render-host';
    body.appendChild(renderer.domElement);
    renderer.autoClearColor = false;
    renderer.domElement.tabIndex = 0;
    renderer.domElement.addEventListener('pointerdown', () => renderer.domElement.focus());
    renderer.domElement.setAttribute('aria-label', 'Interactive ocean scene');
    camera.fov = fov;
    camera.near = 0.3;
    camera.far = 4000;
    camera.position.set(20, 8, 55);
    staticCamera.fov = 60;
    staticCamera.near = 0.1;
    staticCamera.far = 10;
    UpdateCameraRotation();
    SetResolution(resMult);
    new ResizeObserver(() => SetResolution(resMult)).observe(body);

    Skybox.Start();
    scene.add(Skybox.skybox);

    Ocean.Start();
    scene.add(Ocean.surface);

    SeaFloor.Start();
    for (let i = 0; i < SeaFloor.tiles.length; i++)
    {
        scene.add(SeaFloor.tiles[i]);
    }

    Blocks.Start();
    for (let i = 0; i < Blocks.blocks.length; i++)
    {
        scene.add(Blocks.blocks[i]);
    }
}

export function Update()
{
    Skybox.Update();
    Ocean.Update();
    SeaFloor.Update();

    renderer.render(scene, camera);
    renderer.render(axes, staticCamera);
}
