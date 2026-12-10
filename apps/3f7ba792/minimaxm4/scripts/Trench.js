// Pure seabed trench math and input validation.
// This module has no three.js or DOM dependencies so it can be unit tested on its own.

const numberPattern = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

// The accepted range of every trench parameter. The center is limited to the terrain
// extents and the footprint sizes are limited to the terrain size, so a trench can never
// be placed outside of the sea floor.
export function GetTrenchFields(worldHalfSize)
{
    return [
        { key: "centerX", label: "Center X", unit: "m", min: -worldHalfSize, max: worldHalfSize, defaultValue: 0 },
        { key: "centerZ", label: "Center Z", unit: "m", min: -worldHalfSize, max: worldHalfSize, defaultValue: -40 },
        { key: "length", label: "Length", unit: "m", min: 4, max: worldHalfSize * 2, defaultValue: 160 },
        { key: "width", label: "Width", unit: "m", min: 4, max: worldHalfSize * 2, defaultValue: 48 },
        { key: "depth", label: "Depth", unit: "m", min: 1, max: 200, defaultValue: 30 },
        { key: "heading", label: "Heading", unit: "deg", min: -360, max: 360, defaultValue: 20 }
    ];
}

// Validates every field at once. The operation is all or nothing: a single invalid field
// rejects the whole trench and no value is returned, so nothing can be partially applied.
export function ParseTrenchInputs(rawValues, fields)
{
    const values = {};
    const errors = [];

    for (let i = 0; i < fields.length; i++)
    {
        const field = fields[i];
        const raw = rawValues[field.key] === undefined || rawValues[field.key] === null ? "" : String(rawValues[field.key]).trim();

        if (raw.length === 0)
        {
            errors.push(
            {
                key: field.key,
                label: field.label,
                reason: "empty",
                message: field.label + " is empty, enter a number between " + field.min + " and " + field.max + " " + field.unit + "."
            });
            continue;
        }

        if (!numberPattern.test(raw) || !Number.isFinite(Number(raw)))
        {
            errors.push(
            {
                key: field.key,
                label: field.label,
                reason: "not-a-number",
                message: field.label + " must be a number (received \"" + raw + "\")."
            });
            continue;
        }

        const value = Number(raw);

        if (value < field.min || value > field.max)
        {
            errors.push(
            {
                key: field.key,
                label: field.label,
                reason: "out-of-range",
                message: field.label + " must be between " + field.min + " and " + field.max + " " + field.unit + " (received " + raw + ")."
            });
            continue;
        }

        values[field.key] = value;
    }

    return { valid: errors.length === 0, values: errors.length === 0 ? values : null, errors: errors };
}

// The heading turns the long axis of the trench clockwise (seen from above) from +X.
export function GetTrenchFrame(headingDegrees)
{
    const radians = headingDegrees * Math.PI / 180;

    return { cos: Math.cos(radians), sin: Math.sin(radians) };
}

// World XZ position to trench local coordinates (along the length, across the width).
export function ToTrenchLocal(worldX, worldZ, parameters, frame)
{
    const dx = worldX - parameters.centerX;
    const dz = worldZ - parameters.centerZ;

    return { along: dx * frame.cos + dz * frame.sin, across: -dx * frame.sin + dz * frame.cos };
}

export function IsInsideTrench(worldX, worldZ, parameters, frame)
{
    const local = ToTrenchLocal(worldX, worldZ, parameters, frame);

    return Math.abs(local.along) <= parameters.length * 0.5 && Math.abs(local.across) <= parameters.width * 0.5;
}

// World space bounding box of the rotated rectangle, used to limit the vertices to visit.
export function GetTrenchBounds(parameters, frame)
{
    const halfLength = parameters.length * 0.5;
    const halfWidth = parameters.width * 0.5;
    const extentX = Math.abs(halfLength * frame.cos) + Math.abs(halfWidth * frame.sin);
    const extentZ = Math.abs(halfLength * frame.sin) + Math.abs(halfWidth * frame.cos);

    return {
        minX: parameters.centerX - extentX,
        maxX: parameters.centerX + extentX,
        minZ: parameters.centerZ - extentZ,
        maxZ: parameters.centerZ + extentZ
    };
}

export function FormatValue(value)
{
    return String(Math.round(value * 1000) / 1000);
}

export function FormatElevation(value)
{
    return String(Math.round(value * 10) / 10);
}
