/**
 * Draws the DOM label templates (#label1, #label2) into canvases that become
 * the sprite labels of the 3D scene. Rendering the panel ourselves keeps the
 * labels crisp and avoids a DOM-to-canvas screenshot dependency.
 */

const FONT_STACK =
  '"Inter", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, "MachineRoomCJK", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

const WIDTH = 270;
const FONT_SIZE = 16;
const LINE_HEIGHT = 20;
const TEXT_INDENT = 20;
const PADDING = 15;
const HEADING_PADDING_Y = 10;
const PARAGRAPH_GAP = 10;
const SCALE = 2;
const HEADING_COLOR = 'rgba(161, 89, 41, 0.85)';
const BODY_COLOR = 'rgba(72, 58, 46, 0.85)';
const TEXT_COLOR = '#ffffff';

/** Makes sure the bundled CJK face is ready before any label canvas is drawn. */
export async function ensureLabelFont(timeoutMs = 2000) {
  if (!document.fonts || typeof document.fonts.load !== 'function') return false;
  let timer;
  try {
    const faces = await Promise.race([
      document.fonts.load('16px "MachineRoomCJK"', '专线网络接入区移动网络接入区'),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    return Array.isArray(faces) && faces.length > 0;
  } catch (error) {
    console.warn(`[labels] bundled font unavailable: ${error.message}`);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function wrapText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return [text];
  const lines = [];
  let line = '';
  for (const char of text) {
    const candidate = line + char;
    if (line !== '' && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = char;
    } else {
      line = candidate;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

export function drawLabelCanvas(element) {
  const heading = element?.querySelector('.panel-heading')?.textContent?.trim() ?? '';
  const paragraphs = [...(element?.querySelectorAll('.panel-body p') ?? [])]
    .map((node) => node.textContent.trim())
    .filter((text) => text !== '');

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const textX = TEXT_INDENT + PADDING;
  const maxWidth = WIDTH - textX - PADDING;

  ctx.font = `600 ${FONT_SIZE}px ${FONT_STACK}`;
  const headingLines = heading === '' ? [] : wrapText(ctx, heading, maxWidth);
  ctx.font = `400 ${FONT_SIZE}px ${FONT_STACK}`;
  const bodyLines = paragraphs.map((text) => wrapText(ctx, text, maxWidth));

  const headingHeight =
    headingLines.length === 0 ? 0 : headingLines.length * LINE_HEIGHT + HEADING_PADDING_Y * 2;
  const bodyHeight =
    PADDING * 2 +
    bodyLines.reduce((sum, lines) => sum + lines.length * LINE_HEIGHT + PARAGRAPH_GAP, 0);
  const height = Math.max(headingHeight + bodyHeight, 1);

  canvas.width = WIDTH * SCALE;
  canvas.height = Math.round(height * SCALE);
  ctx.scale(SCALE, SCALE);

  ctx.fillStyle = BODY_COLOR;
  ctx.fillRect(0, 0, WIDTH, height);
  if (headingHeight > 0) {
    ctx.fillStyle = HEADING_COLOR;
    ctx.fillRect(0, 0, WIDTH, headingHeight);
  }

  ctx.fillStyle = TEXT_COLOR;
  ctx.textBaseline = 'middle';

  let y = HEADING_PADDING_Y;
  ctx.font = `600 ${FONT_SIZE}px ${FONT_STACK}`;
  for (const line of headingLines) {
    ctx.fillText(line, textX, y + LINE_HEIGHT / 2);
    y += LINE_HEIGHT;
  }

  y = headingHeight + PADDING;
  ctx.font = `400 ${FONT_SIZE}px ${FONT_STACK}`;
  for (const lines of bodyLines) {
    for (const line of lines) {
      ctx.fillText(line, textX, y + LINE_HEIGHT / 2);
      y += LINE_HEIGHT;
    }
    y += PARAGRAPH_GAP;
  }

  return canvas;
}
