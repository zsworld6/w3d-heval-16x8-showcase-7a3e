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
const tileVertexCount = tileSize1 * tileSize1;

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

const numericPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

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

export const terrainInfo = Object.freeze(
{
    tilesPerAxis,
    tileSize,
    tilesRadius,
    worldSize,
    worldSize1,
    scale,
    halfSize,
    minCoordinate: -halfSize,
    maxCoordinate: halfSize
});

export const trenchFields = Object.freeze(
[
    Object.freeze({ key: "centerX", id: "trench-center-x", label: "Center X", min: -halfSize, max: halfSize, unit: "m", value: "0" }),
    Object.freeze({ key: "centerZ", id: "trench-center-z", label: "Center Z", min: -halfSize, max: halfSize, unit: "m", value: "0" }),
    Object.freeze({ key: "length", id: "trench-length", label: "Length", min: 1, max: worldSize, unit: "m", value: "160" }),
    Object.freeze({ key: "width", id: "trench-width", label: "Width", min: 1, max: worldSize, unit: "m", value: "48" }),
    Object.freeze({ key: "depth", id: "trench-depth", label: "Depth", min: 1, max: 500, unit: "m", value: "45" }),
    Object.freeze({ key: "heading", id: "trench-heading", label: "Heading", min: 0, max: 360, unit: "°", value: "0" })
]);

export const trenchState =
{
    applied: false,
    parameters: null,
    ceilingY: null,
    floorY: null,
    affectedTiles: new Array(),
    version: 0
};

export const tiles = new Array(tilesPerAxis * tilesPerAxis);

let worldGeometry;
let worldVertices;
let baseHeights;
let currentHeights;
let baseNormals;
let currentNormals;
let tileWorldIndices;
let started = false;

function ClampGrid(value, max)
{
    return Math.min(max, Math.max(0, Math.floor(value)));
}

function Basis(parameters)
{
    let angle = MathUtils.degToRad(parameters.heading);
    return {
        cos: Math.cos(angle),
        sin: Math.sin(angle),
        halfLength: parameters.length * 0.5,
        halfWidth: parameters.width * 0.5
    };
}

function LocalCoordinates(worldX, worldZ, parameters, basis)
{
    let dx = worldX - parameters.centerX;
    let dz = worldZ - parameters.centerZ;

    return {
        along: dx * basis.cos + dz * basis.sin,
        across: -dx * basis.sin + dz * basis.cos
    };
}

export function IsInsideTrench(worldX, worldZ, parameters = trenchState.parameters)
{
    if (!parameters)
    {
        return false;
    }

    let basis = Basis(parameters);
    let local = LocalCoordinates(worldX, worldZ, parameters, basis);
    return Math.abs(local.along) <= basis.halfLength && Math.abs(local.across) <= basis.halfWidth;
}

function CenterBaseHeight(parameters)
{
    let gridX = ClampGrid(Math.round((parameters.centerX + halfSize) / scale), worldSize);
    let gridZ = ClampGrid(Math.round((parameters.centerZ + halfSize) / scale), worldSize);
    return baseHeights[gridZ * worldSize1 + gridX];
}

export function ValidateTrenchParameters(raw)
{
    let values = {};
    let errors = new Array();
    raw = raw || {};

    for (let i = 0; i < trenchFields.length; i++)
    {
        let field = trenchFields[i];
        let entry = raw[field.key];
        let text = typeof entry == "number" ? String(entry) : entry == null ? "" : String(entry).trim();
        let reason = "";

        if (text == "")
        {
            reason = "empty";
        }
        else if (!numericPattern.test(text))
        {
            reason = "non-numeric";
        }
        else
        {
            let value = Number(text);

            if (!Number.isFinite(value))
            {
                reason = "non-numeric";
            }
            else if (value < field.min || value > field.max)
            {
                reason = "out-of-range";
            }
            else
            {
                values[field.key] = value;
            }
        }

        if (reason)
        {
            let range = field.min + " to " + field.max + field.unit;
            let detail = reason == "empty" ? "is empty; enter a number from " + range : reason == "non-numeric" ? "must be a number" : "is out of range; use " + range;
            let message = "Invalid " + field.label + " (" + field.key + "): " + detail + ".";
            errors.push({ field: field.key, label: field.label, id: field.id, reason, min: field.min, max: field.max, unit: field.unit, message });
        }
    }

    return { valid: errors.length == 0, values, errors, firstError: errors.length > 0 ? errors[0] : null };
}

function GridBounds(parameters, basis)
{
    let extentX = Math.abs(basis.cos) * basis.halfLength + Math.abs(basis.sin) * basis.halfWidth;
    let extentZ = Math.abs(basis.sin) * basis.halfLength + Math.abs(basis.cos) * basis.halfWidth;

    return {
        minX: ClampGrid(Math.ceil((parameters.centerX + halfSize - extentX) / scale), worldSize),
        maxX: ClampGrid(Math.floor((parameters.centerX + halfSize + extentX) / scale), worldSize),
        minZ: ClampGrid(Math.ceil((parameters.centerZ + halfSize - extentZ) / scale), worldSize),
        maxZ: ClampGrid(Math.floor((parameters.centerZ + halfSize + extentZ) / scale), worldSize)
    };
}

function AffectedTiles(bounds)
{
    let minTileX = ClampGrid(Math.floor((bounds.minX - 1) / tileSize), tilesPerAxis - 1);
    let maxTileX = ClampGrid(Math.floor((bounds.maxX + 1) / tileSize), tilesPerAxis - 1);
    let minTileZ = ClampGrid(Math.floor((bounds.minZ - 1) / tileSize), tilesPerAxis - 1);
    let maxTileZ = ClampGrid(Math.floor((bounds.maxZ + 1) / tileSize), tilesPerAxis - 1);
    let affected = new Array();

    for (let tileZ = minTileZ; tileZ <= maxTileZ; tileZ++)
    {
        for (let tileX = minTileX; tileX <= maxTileX; tileX++)
        {
            affected.push(tileZ * tilesPerAxis + tileX);
        }
    }

    return affected;
}

function IsInsideGrid(gridX, gridZ, parameters, basis)
{
    let worldX = gridX * scale - halfSize;
    let worldZ = gridZ * scale - halfSize;
    let local = LocalCoordinates(worldX, worldZ, parameters, basis);
    return Math.abs(local.along) <= basis.halfLength && Math.abs(local.across) <= basis.halfWidth;
}

function SyncTiles()
{
    for (let tileIndex = 0; tileIndex < tiles.length; tileIndex++)
    {
        let geometry = tiles[tileIndex].geometry;
        let positions = geometry.getAttribute("position").array;
        let normals = geometry.getAttribute("normal").array;
        let mapOffset = tileIndex * tileVertexCount;

        for (let vertex = 0; vertex < tileVertexCount; vertex++)
        {
            let worldIndex = tileWorldIndices[mapOffset + vertex];
            let i = vertex * 3;
            let j = worldIndex * 3;

            positions[i + 1] = currentHeights[worldIndex];
            normals[i] = currentNormals[j];
            normals[i + 1] = currentNormals[j + 1];
            normals[i + 2] = currentNormals[j + 2];
        }

        geometry.getAttribute("position").needsUpdate = true;
        geometry.getAttribute("normal").needsUpdate = true;
        geometry.computeBoundingSphere();
    }
}

function RecomputeNormals()
{
    for (let i = 0; i < currentHeights.length; i++)
    {
        worldVertices[i * 3 + 1] = currentHeights[i];
    }

    worldGeometry.getAttribute("position").needsUpdate = true;
    worldGeometry.computeVertexNormals();
    currentNormals.set(worldGeometry.getAttribute("normal").array);
}

export function Start()
{
    if (started)
    {
        return;
    }

    started = true;
    worldVertices = new Float32Array(worldSize1 * worldSize1 * 3);
    baseHeights = new Float32Array(worldSize1 * worldSize1);
    let worldIndices = new Array(worldSize * worldSize * 6);

    for (let z = 0; z < worldSize1; z++)
    {
        for (let x = 0; x < worldSize1; x++)
        {
            let i = (z * worldSize1 + x) * 3;
            worldVertices[i] = x;
            worldVertices[i + 1] = SampleHeight(x, z);
            worldVertices[i + 2] = z;

            baseHeights[z * worldSize1 + x] = worldVertices[i + 1];
        }
    }

    for (let z = 0; z < worldSize; z++)
    {
        for (let x = 0; x < worldSize; x++)
        {
            let v = z * worldSize1 + x;
            let i = (z * worldSize + x) * 6;

            if ((x % 2 == 0 && z % 2 == 0) || (x % 2 == 1 && z % 2 == 1))
            {
                worldIndices[i] = v + worldSize1 + 1;
                worldIndices[i + 1] = v + 1;
                worldIndices[i + 2] = v;

                worldIndices[i + 3] = v;
                worldIndices[i + 4] = v + worldSize1;
                worldIndices[i + 5] = v + worldSize1 + 1;
            }
            else
            {
                worldIndices[i] = v + worldSize1;
                worldIndices[i + 1] = v + 1;
                worldIndices[i + 2] = v;

                worldIndices[i + 3] = v + worldSize1;
                worldIndices[i + 4] = v + worldSize1 + 1;
                worldIndices[i + 5] = v + 1;
            }
        }
    }

    worldGeometry = new BufferGeometry();
    worldGeometry.setAttribute("position", new BufferAttribute(worldVertices, 3));
    worldGeometry.setIndex(worldIndices);
    worldGeometry.computeVertexNormals();

    baseNormals = new Float32Array(worldGeometry.getAttribute("normal").array);
    currentHeights = new Float32Array(baseHeights);
    currentNormals = new Float32Array(baseNormals);
    tileWorldIndices = new Uint32Array(tiles.length * tileVertexCount);

    let indices = new Array(tileSize * tileSize * 6);

    for (let z = 0; z < tileSize; z++)
    {
        for (let x = 0; x < tileSize; x++)
        {
            let v = z * tileSize1 + x;
            let i = (z * tileSize + x) * 6;

            if ((x % 2 == 0 && z % 2 == 0) || (x % 2 == 1 && z % 2 == 1))
            {
                indices[i] = v + tileSize1 + 1;
                indices[i + 1] = v + 1;
                indices[i + 2] = v;

                indices[i + 3] = v;
                indices[i + 4] = v + tileSize1;
                indices[i + 5] = v + tileSize1 + 1;
            }
            else
            {
                indices[i] = v + tileSize1;
                indices[i + 1] = v + 1;
                indices[i + 2] = v;

                indices[i + 3] = v + tileSize1;
                indices[i + 4] = v + tileSize1 + 1;
                indices[i + 5] = v + 1;
            }
        }
    }

    for (let tileZ = 0; tileZ < tilesPerAxis; tileZ++)
    {
        for (let tileX = 0; tileX < tilesPerAxis; tileX++)
        {
            let tileIndex = tileZ * tilesPerAxis + tileX;
            let vertices = new Float32Array(tileVertexCount * 3);
            let normals = new Float32Array(vertices.length);

            for (let z = 0; z < tileSize1; z++)
            {
                for (let x = 0; x < tileSize1; x++)
                {
                    let vertex = z * tileSize1 + x;
                    let i = vertex * 3;
                    let worldX = x + tileX * tileSize;
                    let worldZ = z + tileZ * tileSize;
                    let worldIndex = worldZ * worldSize1 + worldX;
                    let j = worldIndex * 3;

                    tileWorldIndices[tileIndex * tileVertexCount + vertex] = worldIndex;
                    vertices[i] = worldX * scale - halfSize;
                    vertices[i + 1] = baseHeights[worldIndex] * scale;
                    vertices[i + 2] = worldZ * scale - halfSize;

                    normals[i] = baseNormals[j];
                    normals[i + 1] = baseNormals[j + 1];
                    normals[i + 2] = baseNormals[j + 2];
                }
            }

            let geometry = new BufferGeometry();
            geometry.setAttribute("position", new BufferAttribute(vertices, 3));
            geometry.setIndex(indices);
            geometry.setAttribute("normal", new BufferAttribute(normals, 3));

            let mesh = new Mesh();
            mesh.geometry = geometry;
            mesh.material = oceanMaterials.triplanar;
            mesh.visible = false;
            mesh.name = "SeaFloorTile_" + tileX + "_" + tileZ;
            mesh.userData = { tileX, tileZ, tileIndex };

            tiles[tileIndex] = mesh;
        }
    }
}

export function ApplyTrench(values, ...remaining)
{
    if (remaining.length >= 5)
    {
        values =
        {
            centerX: values,
            centerZ: remaining[0],
            length: remaining[1],
            width: remaining[2],
            depth: remaining[3],
            heading: remaining[4]
        };
    }

    let validation = ValidateTrenchParameters(values);
    if (!validation.valid)
    {
        return { applied: false, validation, error: validation.firstError.message || "Invalid " + validation.firstError.label + "." };
    }

    let parameters = validation.values;
    let basis = Basis(parameters);
    let bounds = GridBounds(parameters, basis);
    let ceilingY = Math.fround(CenterBaseHeight(parameters) - parameters.depth);
    let insideCount = 0;

    currentHeights.set(baseHeights);

    for (let gridZ = bounds.minZ; gridZ <= bounds.maxZ; gridZ++)
    {
        for (let gridX = bounds.minX; gridX <= bounds.maxX; gridX++)
        {
            if (IsInsideGrid(gridX, gridZ, parameters, basis))
            {
                let worldIndex = gridZ * worldSize1 + gridX;
                currentHeights[worldIndex] = Math.min(baseHeights[worldIndex], ceilingY);
                insideCount++;
            }
        }
    }

    if (insideCount == 0)
    {
        let gridX = ClampGrid(Math.round((parameters.centerX + halfSize) / scale), worldSize);
        let gridZ = ClampGrid(Math.round((parameters.centerZ + halfSize) / scale), worldSize);
        let worldIndex = gridZ * worldSize1 + gridX;
        bounds = { minX: gridX, maxX: gridX, minZ: gridZ, maxZ: gridZ };
        currentHeights[worldIndex] = Math.min(baseHeights[worldIndex], ceilingY);
    }

    RecomputeNormals();
    SyncTiles();

    trenchState.applied = true;
    trenchState.parameters = Object.assign({}, parameters);
    trenchState.ceilingY = ceilingY;
    trenchState.floorY = ceilingY;
    trenchState.affectedTiles = AffectedTiles(bounds);
    trenchState.version++;

    return { applied: true, parameters: Object.assign({}, parameters), ceilingY, floorY: ceilingY, affectedTiles: new Array(...trenchState.affectedTiles), version: trenchState.version };
}

export function ResetTerrain()
{
    currentHeights.set(baseHeights);
    currentNormals.set(baseNormals);

    for (let i = 0; i < currentHeights.length; i++)
    {
        worldVertices[i * 3 + 1] = baseHeights[i];
    }

    worldGeometry.getAttribute("position").needsUpdate = true;
    worldGeometry.getAttribute("normal").array.set(baseNormals);
    worldGeometry.getAttribute("normal").needsUpdate = true;
    SyncTiles();

    trenchState.applied = false;
    trenchState.parameters = null;
    trenchState.ceilingY = null;
    trenchState.floorY = null;
    trenchState.affectedTiles = new Array();
    trenchState.version++;

    return { restored: true, applied: false, version: trenchState.version };
}

export function GetTerrainData()
{
    return { baseHeights, currentHeights, baseNormals, currentNormals, worldVertices, tileWorldIndices, info: terrainInfo };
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
