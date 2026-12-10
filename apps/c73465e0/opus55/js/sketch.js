const SKETCH_KEY = 'vibe-draw.sketch.v1';

export function initSketch(canvas) {
  const ctx = canvas.getContext('2d');
  let tool = 'pen';
  let drawing = false;
  let sized = false;
  let saved = null;
  try {
    saved = window.localStorage.getItem(SKETCH_KEY);
  } catch {
    saved = null;
  }

  const persist = () => {
    try {
      window.localStorage.setItem(SKETCH_KEY, canvas.toDataURL('image/png'));
    } catch {
      /* storage full or unavailable: sketch stays in memory */
    }
  };

  const restore = (dataUrl) => {
    if (!dataUrl) return;
    const image = new Image();
    image.onload = () => ctx.drawImage(image, 0, 0, canvas.width / devicePixelRatio, canvas.height / devicePixelRatio);
    image.src = dataUrl;
  };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const snapshot = sized ? canvas.toDataURL() : saved;
    sized = true;
    canvas.width = Math.round(rect.width * devicePixelRatio);
    canvas.height = Math.round(rect.height * devicePixelRatio);
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    restore(snapshot);
  }

  const point = (event) => {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };

  canvas.addEventListener('pointerdown', (event) => {
    drawing = true;
    canvas.setPointerCapture(event.pointerId);
    ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = document.querySelector('#sketch-color').value;
    ctx.lineWidth = tool === 'eraser' ? 24 : 3;
    ctx.beginPath();
    ctx.moveTo(...point(event));
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drawing) return;
    ctx.lineTo(...point(event));
    ctx.stroke();
  });
  const end = () => {
    if (!drawing) return;
    drawing = false;
    persist();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  document.querySelectorAll('[data-tool]').forEach((button) => {
    button.addEventListener('click', () => {
      tool = button.dataset.tool;
      document.querySelectorAll('[data-tool]').forEach((other) => {
        other.classList.toggle('active', other === button);
        other.setAttribute('aria-pressed', String(other === button));
      });
    });
  });
  document.querySelector('#sketch-clear').addEventListener('click', () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    persist();
  });

  return { resize };
}
