import { MathUtils } from "three";

export class Random
{
    seed = 0;
    state = 0;
    gradients = [];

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
    
    gradient(column, row)
    {
        const line = this.gradients[row] ??= [];
        if (!line[column]) {
            const angle = this.Generate2D(column, row) * Math.PI * 2;
            line[column] = [Math.cos(angle), Math.sin(angle)];
        }
        return line[column];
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
    
        const topLeft = this.gradient(leftX, topY), topRight = this.gradient(rightX, topY);
        const bottomLeft = this.gradient(leftX, bottomY), bottomRight = this.gradient(rightX, bottomY);
    
        let topLeftNoiseValue = leftOffset * topLeft[0] + topOffset * topLeft[1];
        let topRightNoiseValue = rightOffset * topRight[0] + topOffset * topRight[1];
        let bottomLeftNoiseValue = leftOffset * bottomLeft[0] + bottomOffset * bottomLeft[1];
        let bottomRightNoiseValue = rightOffset * bottomRight[0] + bottomOffset * bottomRight[1];
        
        let topNoiseValue = CubicInterpolation(topLeftNoiseValue, topRightNoiseValue, leftOffset);
        let bottomNoiseValue = CubicInterpolation(bottomLeftNoiseValue, bottomRightNoiseValue, leftOffset);
        return MathUtils.clamp(CubicInterpolation(topNoiseValue, bottomNoiseValue, topOffset), -0.7, 0.7) / 0.7;
    }
    
    Ridge(x, y, p)
    {
        return Math.pow(Math.abs(this.Perlin(x, y)), p);
    }
}
