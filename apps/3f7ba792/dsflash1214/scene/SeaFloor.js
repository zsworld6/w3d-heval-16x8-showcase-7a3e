import { BufferAttribute, BufferGeometry, MathUtils, Mesh, Vector2, Vector3 } from "three";
import * as oceanMaterials from "../materials/OceanMaterial.js";
import { Random } from "../scripts/Random.js";
import { camera } from "../scripts/Scene.js";

const tilesPerAxis = 32;
const tileSize = 32;
const tilesRadius = MathUtils.clamp(8, 1, tilesPerAxis / 2);
const tileSize1 = tileSize + 1;
const worldSize = tilesPerAxis * tileSize;
const worldSize1 = worldSize + 1;
const scale = 1;
const halfSize = tilesPerAxis * tileSize * 0.5 * scale;

const base1 = new Vector2(0.003, 500);
const base2 = new Vector2(0.008, 0.2);
const base3 = new Vector2(0.02, 0.1);

const erosion = new Vector3(0.008, 0.02, 0.1);

const hill = new Vector2(0.03, 100);

const reliefPoints =
[
    0, 0,
    0.12, 0,
    0.25, 0.5,
    0.35, 0.5,
    0.45, 0.75,
    0.5, 0.75,
    0.7, 1,
    1, 1,
];

const random = new Random();

const offsets = new Float64Array(12);
for (let i = 0; i < offsets.length; i++)
{
    offsets[i] = random.Next();
}

function CubicInterpolation(a, b, t)
{
    t = t * t * t * (t * (t * 6 - 15) + 10);
    return (1 - t) * a + t * b;
}

function SampleHeight(x, y)
{
    let h = reliefPoints[0] * base1.y - base1.y;

    x += offsets[0];
    y += offsets[1];
    let t = random.Perlin(x * base1.x, y * base1.x) * 0.5 + 0.5;

    x += offsets[2];
    y += offsets[3];
    t += (random.Perlin(x * base2.x, y * base2.x) * 0.5 + 0.5) * base2.y;

    x += offsets[4];
    y += offsets[5];
    t += (random.Perlin(x * base3.x, y * base3.x) * 0.5 + 0.5) * base3.y;

    t /= 1 + base2.y + base3.y;

    for (let i = 2; i < reliefPoints.length; i += 2)
    {
        if (t <= reliefPoints[i])
        {
            h = CubicInterpolation(reliefPoints[i - 1], reliefPoints[i + 1], MathUtils.mapLinear(t, reliefPoints[i - 2], reliefPoints[i], 0, 1)) * base1.y - base1.y;
            break;
        }
    }

    x += offsets[6];
    y += offsets[7];
    let e = random.Perlin(x * erosion.x, y * erosion.x) * 0.5;

    x += offsets[6];
    y += offsets[7];
    e = Math.max(e - (random.Perlin(x * erosion.y, y * erosion.y) * 0.5 + 0.5) * erosion.z, 0);

    x += offsets[10];
    y += offsets[11];
    h += (random.Perlin(x * hill.x, y * hill.x) * 0.5 + 0.5) * e * hill.y - hill.y * 0.3;

    return h;
}

export const borderRadius = halfSize - tilesRadius * tileSize;
export const terrainBounds = Object.freeze({ minX: -halfSize, maxX: halfSize, minZ: -halfSize, maxZ: halfSize });

export const tiles = new Array(tilesPerAxis * tilesPerAxis);

let baseHeights = null;
let currentHeights = null;
let baseNormals = null;
let worldNormals = null;
let worldGeometry = null;
let worldPositions = null;
let activeTrench = null;

function BaseHeightAt(gridX, gridZ)
{
    const clampedX = MathUtils.clamp(gridX, 0, worldSize);
    const clampedZ = MathUtils.clamp(gridZ, 0, worldSize);
    const x0 = Math.floor(clampedX);
    const z0 = Math.floor(clampedZ);
    const x1 = Math.min(x0 + 1, worldSize);
    const z1 = Math.min(z0 + 1, worldSize);
    const tx = clampedX - x0;
    const tz = clampedZ - z0;

    const h00 = baseHeights[z0 * worldSize1 + x0];
    const h10 = baseHeights[z0 * worldSize1 + x1];
    const h01 = baseHeights[z1 * worldSize1 + x0];
    const h11 = baseHeights[z1 * worldSize1 + x1];

    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}

function UpdateWorldPositions()
{
    for (let index = 0; index < currentHeights.length; index++)
    {
        worldPositions[index * 3 + 1] = currentHeights[index] * scale;
    }
}

function SyncTiles()
{
    for (let tileZ = 0; tileZ < tilesPerAxis; tileZ++)
    {
        for (let tileX = 0; tileX < tilesPerAxis; tileX++)
        {
            const mesh = tiles[tileZ * tilesPerAxis + tileX];
            const positionAttribute = mesh.geometry.getAttribute("position");
            const normalAttribute = mesh.geometry.getAttribute("normal");
            const tilePositions = positionAttribute.array;
            const tileNormals = normalAttribute.array;

            for (let z = 0; z < tileSize1; z++)
            {
                const worldZ = tileZ * tileSize + z;
                const worldRowStart = worldZ * worldSize1 + tileX * tileSize;
                const tileRowStart = z * tileSize1;

                for (let x = 0; x < tileSize1; x++)
                {
                    const worldIndex = worldRowStart + x;
                    const tileIndex = (tileRowStart + x) * 3;
                    const worldIndex3 = worldIndex * 3;

                    tilePositions[tileIndex + 1] = currentHeights[worldIndex] * scale;
                    tileNormals[tileIndex] = worldNormals[worldIndex3];
                    tileNormals[tileIndex + 1] = worldNormals[worldIndex3 + 1];
                    tileNormals[tileIndex + 2] = worldNormals[worldIndex3 + 2];
                }
            }

            positionAttribute.needsUpdate = true;
            normalAttribute.needsUpdate = true;
            mesh.geometry.computeBoundingBox();
            mesh.geometry.computeBoundingSphere();
        }
    }
}

export function Start()
{
    baseHeights = new Float32Array(worldSize1 * worldSize1);
    currentHeights = new Float32Array(baseHeights.length);

    const worldVertices = new Float32Array(baseHeights.length * 3);
    const worldIndices = new Array(worldSize * worldSize * 6);

    for (let z = 0; z < worldSize1; z++)
    {
        for (let x = 0; x < worldSize1; x++)
        {
            const index = (z * worldSize1 + x) * 3;
            const height = SampleHeight(x, z);
            worldVertices[index] = (x - halfSize) * scale;
            worldVertices[index + 1] = height * scale;
            worldVertices[index + 2] = (z - halfSize) * scale;
            baseHeights[z * worldSize1 + x] = height;
        }
    }

    currentHeights.set(baseHeights);

    for (let z = 0; z < worldSize; z++)
    {
        for (let x = 0; x < worldSize; x++)
        {
            const v = z * worldSize1 + x;
            const index = (z * worldSize + x) * 6;

            if ((x % 2 == 0 && z % 2 == 0) || (x % 2 == 1 && z % 2 == 1))
            {
                worldIndices[index] = v + worldSize1 + 1;
                worldIndices[index + 1] = v + 1;
                worldIndices[index + 2] = v;

                worldIndices[index + 3] = v;
                worldIndices[index + 4] = v + worldSize1;
                worldIndices[index + 5] = v + worldSize1 + 1;
            }
            else
            {
                worldIndices[index] = v + worldSize1;
                worldIndices[index + 1] = v + 1;
                worldIndices[index + 2] = v;

                worldIndices[index + 3] = v + worldSize1;
                worldIndices[index + 4] = v + worldSize1 + 1;
                worldIndices[index + 5] = v + 1;
            }
        }
    }

    worldGeometry = new BufferGeometry();
    worldGeometry.setAttribute("position", new BufferAttribute(worldVertices, 3));
    worldGeometry.setIndex(worldIndices);
    worldGeometry.computeVertexNormals();

    worldPositions = worldGeometry.getAttribute("position").array;
    worldNormals = worldGeometry.getAttribute("normal").array;
    baseNormals = new Float32Array(worldNormals);

    const indices = new Array(tileSize * tileSize * 6);

    for (let z = 0; z < tileSize; z++)
    {
        for (let x = 0; x < tileSize; x++)
        {
            const v = z * tileSize1 + x;
            const index = (z * tileSize + x) * 6;

            if ((x % 2 == 0 && z % 2 == 0) || (x % 2 == 1 && z % 2 == 1))
            {
                indices[index] = v + tileSize1 + 1;
                indices[index + 1] = v + 1;
                indices[index + 2] = v;

                indices[index + 3] = v;
                indices[index + 4] = v + tileSize1;
                indices[index + 5] = v + tileSize1 + 1;
            }
            else
            {
                indices[index] = v + tileSize1;
                indices[index + 1] = v + 1;
                indices[index + 2] = v;

                indices[index + 3] = v + tileSize1;
                indices[index + 4] = v + tileSize1 + 1;
                indices[index + 5] = v + 1;
            }
        }
    }

    for (let tileZ = 0; tileZ < tilesPerAxis; tileZ++)
    {
        for (let tileX = 0; tileX < tilesPerAxis; tileX++)
        {
            const vertices = new Float32Array(tileSize1 * tileSize1 * 3);
            const normals = new Float32Array(vertices.length);

            for (let z = 0; z < tileSize1; z++)
            {
                for (let x = 0; x < tileSize1; x++)
                {
                    const index = (z * tileSize1 + x) * 3;
                    const worldX = x + tileX * tileSize;
                    const worldZ = z + tileZ * tileSize;
                    const worldIndex = worldZ * worldSize1 + worldX;

                    vertices[index] = (worldX - halfSize) * scale;
                    vertices[index + 1] = currentHeights[worldIndex] * scale;
                    vertices[index + 2] = (worldZ - halfSize) * scale;

                    const normalIndex = worldIndex * 3;
                    normals[index] = worldNormals[normalIndex];
                    normals[index + 1] = worldNormals[normalIndex + 1];
                    normals[index + 2] = worldNormals[normalIndex + 2];
                }
            }

            const geometry = new BufferGeometry();
            geometry.setAttribute("position", new BufferAttribute(vertices, 3));
            geometry.setIndex(indices);
            geometry.setAttribute("normal", new BufferAttribute(normals, 3));
            geometry.computeBoundingBox();
            geometry.computeBoundingSphere();

            const mesh = new Mesh();
            mesh.geometry = geometry;
            mesh.material = oceanMaterials.triplanar;
            mesh.visible = false;

            tiles[tileZ * tilesPerAxis + tileX] = mesh;
        }
    }
}

export function ApplyTrench(parameters)
{
    if (!baseHeights)
    {
        return null;
    }

    const { centerX, centerZ, length, width, depth, heading } = parameters;
    const centerGridX = centerX + halfSize;
    const centerGridZ = centerZ + halfSize;
    const floorY = BaseHeightAt(centerGridX, centerGridZ) - depth;
    const halfLength = length * 0.5;
    const halfWidth = width * 0.5;
    const radians = MathUtils.degToRad(heading);
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);

    currentHeights.set(baseHeights);

    const extentX = Math.abs(cos) * halfLength + Math.abs(sin) * halfWidth;
    const extentZ = Math.abs(sin) * halfLength + Math.abs(cos) * halfWidth;
    const minGridX = Math.max(0, Math.floor(centerGridX - extentX));
    const maxGridX = Math.min(worldSize, Math.ceil(centerGridX + extentX));
    const minGridZ = Math.max(0, Math.floor(centerGridZ - extentZ));
    const maxGridZ = Math.min(worldSize, Math.ceil(centerGridZ + extentZ));
    const epsilon = 1e-7;

    for (let gridZ = minGridZ; gridZ <= maxGridZ; gridZ++)
    {
        const deltaZ = gridZ - centerGridZ;

        for (let gridX = minGridX; gridX <= maxGridX; gridX++)
        {
            const deltaX = gridX - centerGridX;
            const alongLength = deltaX * cos + deltaZ * sin;
            const alongWidth = -deltaX * sin + deltaZ * cos;

            if (Math.abs(alongLength) <= halfLength + epsilon && Math.abs(alongWidth) <= halfWidth + epsilon)
            {
                currentHeights[gridZ * worldSize1 + gridX] = floorY;
            }
        }
    }

    UpdateWorldPositions();
    worldGeometry.computeVertexNormals();
    worldNormals = worldGeometry.getAttribute("normal").array;
    SyncTiles();

    activeTrench =
    {
        centerX,
        centerZ,
        length,
        width,
        depth,
        heading,
        floorY
    };

    return { ...activeTrench };
}

export function ResetTerrain()
{
    if (!baseHeights)
    {
        return;
    }

    currentHeights.set(baseHeights);
    worldNormals.set(baseNormals);
    worldGeometry.getAttribute("normal").needsUpdate = true;
    UpdateWorldPositions();
    activeTrench = null;
    SyncTiles();
}

export function GetActiveTrench()
{
    return activeTrench ? { ...activeTrench } : null;
}

let lastTilesIndices = new Array();

export function Update()
{
    let playerTile = MathUtils.clamp(Math.round((camera.position.z + halfSize) / tileSize), tilesRadius, tilesPerAxis - tilesRadius) * tilesPerAxis + MathUtils.clamp(Math.round((camera.position.x + halfSize) / tileSize), tilesRadius, tilesPerAxis - tilesRadius);

    for (let i = 0; i < lastTilesIndices.length; i++)
    {
        tiles[lastTilesIndices[i]].visible = false;
    }

    lastTilesIndices = new Array();

    for (let z = -tilesRadius; z < tilesRadius; z++)
    {
        for (let x = -tilesRadius; x < tilesRadius; x++)
        {
            let i = playerTile + z * tilesPerAxis + x;
            lastTilesIndices.push(i);
            tiles[i].visible = true;
        }
    }
}
