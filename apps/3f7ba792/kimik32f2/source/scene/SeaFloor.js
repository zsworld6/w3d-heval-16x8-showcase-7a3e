import { BufferAttribute, BufferGeometry, MathUtils, Mesh, Vector2, Vector3 } from "three";
import * as oceanMaterials from "../materials/OceanMaterial.js";
import { Random } from "../scripts/Random.js";
import { camera } from "../scripts/Scene.js";

export const tilesPerAxis = 32;
export const tileSize = 32;
const tilesRadius = MathUtils.clamp(8, 1, tilesPerAxis / 2);
const tileSize1 = tileSize + 1;
export const worldSize = tilesPerAxis * tileSize;
export const worldSize1 = worldSize + 1;
const scale = 1;
export const halfSize = tilesPerAxis * tileSize * 0.5 * scale;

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

export function SampleHeight(x, y)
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

export const TRENCH_FIELDS = Object.freeze([
    Object.freeze({ key: "centerX", label: "Center X", min: -512, max: 512, unit: "m", defaultValue: 0, inputId: "trench-center-x" }),
    Object.freeze({ key: "centerZ", label: "Center Z", min: -512, max: 512, unit: "m", defaultValue: 0, inputId: "trench-center-z" }),
    Object.freeze({ key: "length", label: "Length", min: 0.1, max: 1024, unit: "m", defaultValue: 120, inputId: "trench-length" }),
    Object.freeze({ key: "width", label: "Width", min: 0.1, max: 1024, unit: "m", defaultValue: 60, inputId: "trench-width" }),
    Object.freeze({ key: "depth", label: "Depth", min: 0.1, max: 500, unit: "m", defaultValue: 40, inputId: "trench-depth" }),
    Object.freeze({ key: "heading", label: "Heading", min: -360, max: 360, unit: "°", defaultValue: 0, inputId: "trench-heading" }),
]);

export const TRENCH_LIMITS = Object.freeze(Object.fromEntries(
    TRENCH_FIELDS.map(field => [field.key, Object.freeze({ min: field.min, max: field.max })]),
));

const numericPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

let baseHeights = null;
let baseNormals = null;
let currentHeights = null;
let currentNormals = null;
let normalScratch = new Float32Array(0);
const normalVector = new Vector3();
const tileTouched = new Uint8Array(tilesPerAxis * tilesPerAxis);

let appliedParameters = null;
let appliedBounds = null;
let appliedCeilingY = null;
let revision = 0;
const stateListeners = new Set();

export const borderRadius = halfSize - tilesRadius * tileSize;

export const tiles = new Array(tilesPerAxis * tilesPerAxis);

export function Start()
{
    const heights = new Float32Array(worldSize1 * worldSize1);

    const worldVertices = new Float32Array(heights.length * 3);
    const worldIndices = new Array(worldSize * worldSize * 6);

    for (let z = 0; z < worldSize1; z++)
    {
        for (let x = 0; x < worldSize1; x++)
        {
            const i = (z * worldSize1 + x) * 3;
            worldVertices[i] = x;
            worldVertices[i + 1] = SampleHeight(x, z);
            worldVertices[i + 2] = z;

            heights[z * worldSize1 + x] = worldVertices[i + 1];
        }
    }

    for (let z = 0; z < worldSize; z++)
    {
        for (let x = 0; x < worldSize; x++)
        {
            const v = z * worldSize1 + x;
            const i = (z * worldSize + x) * 6;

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

    const worldGeometry = new BufferGeometry();
    worldGeometry.setAttribute("position", new BufferAttribute(worldVertices, 3));
    worldGeometry.setIndex(worldIndices);
    worldGeometry.computeVertexNormals();
    const worldNormals = worldGeometry.getAttribute("normal").array;

    baseHeights = new Float32Array(heights);
    currentHeights = new Float32Array(heights);
    baseNormals = new Float32Array(worldNormals);
    currentNormals = new Float32Array(worldNormals);
    appliedParameters = null;
    appliedBounds = null;
    appliedCeilingY = null;
    tileTouched.fill(0);
    revision = 0;

    const indices = new Array(tileSize * tileSize * 6);

    for (let z = 0; z < tileSize; z++)
    {
        for (let x = 0; x < tileSize; x++)
        {
            const v = z * tileSize1 + x;
            const i = (z * tileSize + x) * 6;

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
            const vertices = new Float32Array(tileSize1 * tileSize1 * 3);
            const normals = new Float32Array(vertices.length);

            for (let z = 0; z < tileSize1; z++)
            {
                for (let x = 0; x < tileSize1; x++)
                {
                    const i = (z * tileSize1 + x) * 3;
                    const worldX = x + tileX * tileSize;
                    const worldZ = z + tileZ * tileSize;

                    vertices[i] = (worldX - halfSize) * scale;
                    vertices[i + 1] = heights[worldZ * worldSize1 + worldX] * scale;
                    vertices[i + 2] = (worldZ - halfSize) * scale;

                    const j = ((tileZ * tileSize + z) * worldSize1 + tileX * tileSize + x) * 3;

                    normals[i] = worldNormals[j];
                    normals[i + 1] = worldNormals[j + 1];
                    normals[i + 2] = worldNormals[j + 2];
                }
            }

            const geometry = new BufferGeometry();
            geometry.setAttribute("position", new BufferAttribute(vertices, 3));
            geometry.setIndex(indices);
            geometry.setAttribute("normal", new BufferAttribute(normals, 3));

            const mesh = new Mesh();
            mesh.geometry = geometry;
            mesh.material = oceanMaterials.triplanar;
            mesh.visible = false;

            tiles[tileZ * tilesPerAxis + tileX] = mesh;
        }
    }
}

function InvalidField(field, code, reason, displayValue)
{
    return {
        ok: false,
        valid: false,
        field: field.key,
        fieldKey: field.key,
        fieldLabel: field.label,
        label: field.label,
        inputId: field.inputId,
        code,
        reason,
        message: `Error: ${field.label} ${reason}. Terrain unchanged.`,
        value: displayValue,
    };
}

export function ValidateTrenchParameters(input)
{
    const source = input && typeof input === "object" ? input : {};
    const values = {};
    const display = {};

    for (const field of TRENCH_FIELDS)
    {
        const raw = source[field.key];
        const text = typeof raw === "string" ? raw.trim() : raw === null || raw === undefined ? "" : String(raw);
        display[field.key] = text;

        if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === ""))
        {
            return InvalidField(field, "empty", "must not be empty", text);
        }

        if (typeof raw !== "number" && (typeof raw !== "string" || !numericPattern.test(text)))
        {
            return InvalidField(field, "non-numeric", `must be numeric — a finite number (received "${text}")`, text);
        }

        const value = Number(raw);
        if (!Number.isFinite(value))
        {
            return InvalidField(field, "non-numeric", `must be numeric — a finite number (received "${text}")`, text);
        }

        if (value < field.min || value > field.max)
        {
            return InvalidField(field, "range", `is out of range (expected ${field.min} to ${field.max}, received ${text})`, text);
        }

        values[field.key] = value;
    }

    return { ok: true, valid: true, values, display };
}

function SampleBaselineBilinear(worldX, worldZ)
{
    const fx = MathUtils.clamp(worldX + halfSize, 0, worldSize);
    const fz = MathUtils.clamp(worldZ + halfSize, 0, worldSize);
    const x0 = Math.min(Math.floor(fx), worldSize - 1);
    const z0 = Math.min(Math.floor(fz), worldSize - 1);
    const tx = fx - x0;
    const tz = fz - z0;

    const h00 = baseHeights[z0 * worldSize1 + x0];
    const h10 = baseHeights[z0 * worldSize1 + x0 + 1];
    const h01 = baseHeights[(z0 + 1) * worldSize1 + x0];
    const h11 = baseHeights[(z0 + 1) * worldSize1 + x0 + 1];

    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}

function UnionBounds(a, b)
{
    if (!a) return b ? { ...b } : null;
    if (!b) return { ...a };
    return {
        minGX: Math.min(a.minGX, b.minGX),
        maxGX: Math.max(a.maxGX, b.maxGX),
        minGZ: Math.min(a.minGZ, b.minGZ),
        maxGZ: Math.max(a.maxGZ, b.maxGZ),
    };
}

function RecomputeNormalsInRegion(region)
{
    const minGX = region.minGX;
    const maxGX = region.maxGX;
    const minGZ = region.minGZ;
    const maxGZ = region.maxGZ;
    const width = maxGX - minGX + 1;
    const height = maxGZ - minGZ + 1;
    const scratchLength = width * height * 3;

    if (normalScratch.length < scratchLength)
    {
        normalScratch = new Float32Array(scratchLength);
    }
    normalScratch.fill(0, 0, scratchLength);

    function addNormal(gx, gz, nx, ny, nz)
    {
        if (gx < minGX || gx > maxGX || gz < minGZ || gz > maxGZ) return;
        const offset = ((gz - minGZ) * width + (gx - minGX)) * 3;
        normalScratch[offset] = normalScratch[offset] + nx;
        normalScratch[offset + 1] = normalScratch[offset + 1] + ny;
        normalScratch[offset + 2] = normalScratch[offset + 2] + nz;
    }

    function addTriangle(ax, az, ai, bx, bz, bi, cx, cz, ci)
    {
        const cbx = cx - bx;
        const cby = currentHeights[ci] - currentHeights[bi];
        const cbz = cz - bz;
        const abx = ax - bx;
        const aby = currentHeights[ai] - currentHeights[bi];
        const abz = az - bz;

        const nx = cby * abz - cbz * aby;
        const ny = cbz * abx - cbx * abz;
        const nz = cbx * aby - cby * abx;

        addNormal(ax, az, nx, ny, nz);
        addNormal(bx, bz, nx, ny, nz);
        addNormal(cx, cz, nx, ny, nz);
    }

    const cellMinX = Math.max(0, minGX - 1);
    const cellMaxX = Math.min(worldSize - 1, maxGX);
    const cellMinZ = Math.max(0, minGZ - 1);
    const cellMaxZ = Math.min(worldSize - 1, maxGZ);

    for (let z = cellMinZ; z <= cellMaxZ; z++)
    {
        for (let x = cellMinX; x <= cellMaxX; x++)
        {
            const v = z * worldSize1 + x;
            if ((x % 2 === 0 && z % 2 === 0) || (x % 2 === 1 && z % 2 === 1))
            {
                addTriangle(x + 1, z + 1, v + worldSize1 + 1, x + 1, z, v + 1, x, z, v);
                addTriangle(x, z, v, x, z + 1, v + worldSize1, x + 1, z + 1, v + worldSize1 + 1);
            }
            else
            {
                addTriangle(x, z + 1, v + worldSize1, x + 1, z, v + 1, x, z, v);
                addTriangle(x, z + 1, v + worldSize1, x + 1, z + 1, v + worldSize1 + 1, x + 1, z, v + 1);
            }
        }
    }

    for (let gz = minGZ; gz <= maxGZ; gz++)
    {
        for (let gx = minGX; gx <= maxGX; gx++)
        {
            const offset = ((gz - minGZ) * width + (gx - minGX)) * 3;
            normalVector.set(normalScratch[offset], normalScratch[offset + 1], normalScratch[offset + 2]).normalize();
            const target = (gz * worldSize1 + gx) * 3;
            currentNormals[target] = normalVector.x;
            currentNormals[target + 1] = normalVector.y;
            currentNormals[target + 2] = normalVector.z;
        }
    }
}

function SyncTilesInRegion(region)
{
    let updatedTiles = 0;

    for (let tileZ = 0; tileZ < tilesPerAxis; tileZ++)
    {
        const startGZ = tileZ * tileSize;
        const endGZ = startGZ + tileSize;
        if (endGZ < region.minGZ || startGZ > region.maxGZ) continue;

        for (let tileX = 0; tileX < tilesPerAxis; tileX++)
        {
            const startGX = tileX * tileSize;
            const endGX = startGX + tileSize;
            if (endGX < region.minGX || startGX > region.maxGX) continue;

            const tileIndex = tileZ * tilesPerAxis + tileX;
            const geometry = tiles[tileIndex].geometry;
            const position = geometry.getAttribute("position");
            const normal = geometry.getAttribute("normal");
            const positions = position.array;
            const normals = normal.array;

            for (let z = 0; z < tileSize1; z++)
            {
                const gridZ = startGZ + z;
                for (let x = 0; x < tileSize1; x++)
                {
                    const gridX = startGX + x;
                    const i = (z * tileSize1 + x) * 3;
                    const worldIndex = gridZ * worldSize1 + gridX;
                    const normalIndex = worldIndex * 3;

                    positions[i + 1] = currentHeights[worldIndex] * scale;
                    normals[i] = currentNormals[normalIndex];
                    normals[i + 1] = currentNormals[normalIndex + 1];
                    normals[i + 2] = currentNormals[normalIndex + 2];
                }
            }

            position.needsUpdate = true;
            normal.needsUpdate = true;
            geometry.computeBoundingBox();
            geometry.computeBoundingSphere();
            tileTouched[tileIndex] = 1;
            updatedTiles++;
        }
    }

    return updatedTiles;
}

function EmitStateChange(event)
{
    for (const listener of stateListeners)
    {
        listener(event);
    }
}

export function OnTrenchStateChange(listener)
{
    stateListeners.add(listener);
    return () => stateListeners.delete(listener);
}

export function ApplyTrench(parameters)
{
    if (!baseHeights || !currentHeights || !currentNormals)
    {
        return {
            ok: false,
            valid: false,
            code: "not-ready",
            reason: "terrain is not initialized",
            message: "Error: terrain is not initialized. Terrain unchanged.",
        };
    }

    const validation = ValidateTrenchParameters(parameters);
    if (!validation.ok)
    {
        return validation;
    }

    const values = validation.values;
    const angle = values.heading * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const halfLength = values.length * 0.5;
    const halfWidth = values.width * 0.5;
    const radius = Math.hypot(halfLength, halfWidth);

    const centerBaseHeight = SampleBaselineBilinear(values.centerX, values.centerZ);
    const ceilingY = Math.fround(centerBaseHeight - values.depth);

    const searchMinGX = Math.max(0, Math.floor(values.centerX + halfSize - radius));
    const searchMaxGX = Math.min(worldSize, Math.ceil(values.centerX + halfSize + radius));
    const searchMinGZ = Math.max(0, Math.floor(values.centerZ + halfSize - radius));
    const searchMaxGZ = Math.min(worldSize, Math.ceil(values.centerZ + halfSize + radius));

    if (appliedBounds)
    {
        for (let gz = appliedBounds.minGZ; gz <= appliedBounds.maxGZ; gz++)
        {
            for (let gx = appliedBounds.minGX; gx <= appliedBounds.maxGX; gx++)
            {
                const index = gz * worldSize1 + gx;
                currentHeights[index] = baseHeights[index];
            }
        }
    }

    let matchedBounds = null;
    let affectedVertices = 0;
    let loweredVertices = 0;

    for (let gz = searchMinGZ; gz <= searchMaxGZ; gz++)
    {
        const worldZ = gz - halfSize;
        for (let gx = searchMinGX; gx <= searchMaxGX; gx++)
        {
            const dx = (gx - halfSize) - values.centerX;
            const dz = worldZ - values.centerZ;
            const localX = dx * cos - dz * sin;
            const localZ = dx * sin + dz * cos;

            if (Math.abs(localX) > halfLength || Math.abs(localZ) > halfWidth) continue;

            const index = gz * worldSize1 + gx;
            const nextHeight = Math.min(baseHeights[index], ceilingY);
            if (nextHeight !== currentHeights[index])
            {
                currentHeights[index] = nextHeight;
            }
            if (nextHeight < baseHeights[index])
            {
                loweredVertices++;
            }

            affectedVertices++;
            if (!matchedBounds)
            {
                matchedBounds = { minGX: gx, maxGX: gx, minGZ: gz, maxGZ: gz };
            }
            else
            {
                matchedBounds.minGX = Math.min(matchedBounds.minGX, gx);
                matchedBounds.maxGX = Math.max(matchedBounds.maxGX, gx);
                matchedBounds.minGZ = Math.min(matchedBounds.minGZ, gz);
                matchedBounds.maxGZ = Math.max(matchedBounds.maxGZ, gz);
            }
        }
    }

    const changedRegion = UnionBounds(appliedBounds, matchedBounds);
    let updatedTiles = 0;
    if (changedRegion)
    {
        const normalRegion = {
            minGX: Math.max(0, changedRegion.minGX - 1),
            maxGX: Math.min(worldSize, changedRegion.maxGX + 1),
            minGZ: Math.max(0, changedRegion.minGZ - 1),
            maxGZ: Math.min(worldSize, changedRegion.maxGZ + 1),
        };
        RecomputeNormalsInRegion(normalRegion);
        updatedTiles = SyncTilesInRegion(normalRegion);
    }

    appliedParameters = { ...values };
    appliedBounds = matchedBounds ? { ...matchedBounds } : null;
    appliedCeilingY = ceilingY;
    revision++;

    const result = {
        ok: true,
        valid: true,
        parameters: { ...values },
        display: { ...validation.display },
        ceilingY,
        centerBaseHeight,
        affectedVertices,
        loweredVertices,
        updatedTiles,
        revision,
    };

    EmitStateChange({ type: "apply", ...result, parameters: { ...values }, display: { ...validation.display } });
    return result;
}

export function ResetTerrain()
{
    if (!baseHeights || !currentHeights || !currentNormals)
    {
        return { ok: false, code: "not-ready", message: "Terrain is not initialized." };
    }

    for (let tileIndex = 0; tileIndex < tiles.length; tileIndex++)
    {
        if (!tileTouched[tileIndex]) continue;

        const tileZ = Math.floor(tileIndex / tilesPerAxis);
        const tileX = tileIndex % tilesPerAxis;
        const startGX = tileX * tileSize;
        const startGZ = tileZ * tileSize;
        const geometry = tiles[tileIndex].geometry;
        const position = geometry.getAttribute("position");
        const normal = geometry.getAttribute("normal");
        const positions = position.array;
        const normals = normal.array;

        for (let z = 0; z < tileSize1; z++)
        {
            for (let x = 0; x < tileSize1; x++)
            {
                const i = (z * tileSize1 + x) * 3;
                const worldIndex = (startGZ + z) * worldSize1 + startGX + x;
                const normalIndex = worldIndex * 3;

                positions[i + 1] = baseHeights[worldIndex] * scale;
                currentHeights[worldIndex] = baseHeights[worldIndex];
                normals[i] = baseNormals[normalIndex];
                normals[i + 1] = baseNormals[normalIndex + 1];
                normals[i + 2] = baseNormals[normalIndex + 2];
                currentNormals[normalIndex] = baseNormals[normalIndex];
                currentNormals[normalIndex + 1] = baseNormals[normalIndex + 1];
                currentNormals[normalIndex + 2] = baseNormals[normalIndex + 2];
            }
        }

        position.needsUpdate = true;
        normal.needsUpdate = true;
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
    }

    tileTouched.fill(0);
    appliedParameters = null;
    appliedBounds = null;
    appliedCeilingY = null;
    revision++;

    const result = { ok: true, revision };
    EmitStateChange({ type: "reset", ...result });
    return result;
}

export function GetTrenchState()
{
    return {
        applied: appliedParameters !== null,
        parameters: appliedParameters ? { ...appliedParameters } : null,
        ceilingY: appliedCeilingY,
        bounds: appliedBounds ? { ...appliedBounds } : null,
        revision,
    };
}

export function GetTrenchFieldConfig()
{
    return TRENCH_FIELDS;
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
