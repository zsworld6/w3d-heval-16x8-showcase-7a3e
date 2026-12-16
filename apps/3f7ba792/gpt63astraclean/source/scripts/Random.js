import { MathUtils } from "three";

export class Random
{
    gradients = [];

    Gradient(column, row)
    {
        const line = this.gradients[row] ??= [];
        if (!line[column])
        {
            const angle = this.Generate2D(column, row) * Math.PI * 2;
            line[column] = { x: Math.cos(angle), y: Math.sin(angle) };
        }
        return line[column];
    }

    seed = 0;
    state = 0;

    constructor(seed)
    {
        if (seed)
        {
            this.seed = seed;
            this.state = this.Generate(seed);
        }
        else
        {
            this.seed = Math.random();
            this.state = this.Generate(this.seed);
        }
    }

    Next()
    {
        this.state = this.Generate(this.state);
        return this.state;
    }

    Generate(x)
    {
        let n = Math.sin(x * 12.9898) * 43758.5453;
        return n - Math.floor(n);
    }
    
    Generate2D(x, y)
    {
        x += this.seed;
        y += this.seed;

        let n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        return n - Math.floor(n);
    }
    
    Perlin(x, y)
    {
        function CubicInterpolation(a, b, t)
        {
            t = t * t * t * (t * (t * 6 - 15) + 10);
            return (1 - t) * a + t * b;
        }
    
        let leftX = Math.floor(x);
        let topY = Math.floor(y);
        let rightX = leftX + 1;
        let bottomY = topY + 1;
        let leftOffset = x - leftX;
        let topOffset = y - topY;
        let rightOffset = x - rightX;
        let bottomOffset = y - bottomY;
    
        const topLeft = this.Gradient(leftX, topY);
        const topRight = this.Gradient(rightX, topY);
        const bottomLeft = this.Gradient(leftX, bottomY);
        const bottomRight = this.Gradient(rightX, bottomY);
    
        let topLeftNoiseValue = leftOffset * topLeft.x + topOffset * topLeft.y;
        let topRightNoiseValue = rightOffset * topRight.x + topOffset * topRight.y;
        let bottomLeftNoiseValue = leftOffset * bottomLeft.x + bottomOffset * bottomLeft.y;
        let bottomRightNoiseValue = rightOffset * bottomRight.x + bottomOffset * bottomRight.y;
        
        let topNoiseValue = CubicInterpolation(topLeftNoiseValue, topRightNoiseValue, leftOffset);
        let bottomNoiseValue = CubicInterpolation(bottomLeftNoiseValue, bottomRightNoiseValue, leftOffset);
        return MathUtils.clamp(CubicInterpolation(topNoiseValue, bottomNoiseValue, topOffset), -0.7, 0.7) / 0.7;
    }
    
    Ridge(x, y, p)
    {
        return Math.pow(Math.abs(this.Perlin(x, y)), p);
    }
}
