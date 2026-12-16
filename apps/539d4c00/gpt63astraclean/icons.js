const mouse = 'M5 9a7 7 0 1 1 14 0v6a7 7 0 1 1-14 0Z';
const paths = {
  moon: 'M20.8 13.2A9 9 0 0 1 10.8 3.2a9 9 0 1 0 10 10Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  camera:'M3 7h4l2-3h6l2 3h4q1 0 1 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 1-2M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  upload:'M12 16V3m-5 5 5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  pointer:'M4 3l16 7-7 3-3 7Z',
  move:'M2 12h20M12 2v20M5 9l-3 3 3 3m14-6 3 3-3 3M9 5l3-3 3 3M9 19l3 3 3-3',
  grid:'M3 3h18v18H3zM9 3v18m6 0V3M3 9h18M3 15h18',
  sky:'M2 20 9 6l5 10 3-6 5 10ZM18 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  focus:'M3 9V4q0-1 1-1h5m6 0h5q1 0 1 1v5M3 15v5q0 1 1 1h5m6 0h5q1 0 1-1v-5M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  mouse:mouse+'M5 10h14M12 2v8M6 9q0-6 5-6v6Z',
  right:mouse+'M5 10h14M12 2v8M18 9q0-6-5-6v6Z',
  scroll:mouse+'M12 6v5',
  play:'M5 3q0-1 1 0l14 8q1 1 0 2L6 21q-1 1-1 0Z',
  pause:'M6 5h3v14H6zM15 5h3v14h-3z',
  restart:'M3 4v6h6M3 10a9 9 0 1 1 2 8',
  diamond:'M12 2 22 12 12 22 2 12Z',
  route:'M8 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8 5h10a3.5 3.5 0 1 1 0 7H6a3.5 3.5 0 1 0 0 7h10M22 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  layers:'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  cube:'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5m-9 5v10',
  down:'M6 9l6 6 6-6',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 14q0 1 1 1h10q1 0 1-1l1-14M10 10v7m4-7v7',
  code:'M8 3H7q-2 0-2 2v4q0 3-3 3 3 0 3 3v4q0 2 2 2h1M16 3h1q2 0 2 2v4q0 3 3 3-3 0-3 3v4q0 2-2 2h-1',
  format:'M3 5h18M8 10h10M8 15h7M3 20h18',
  check:'M4 12l5 5L20 6'
};

export function icons() {
  for (const element of document.querySelectorAll('[data-icon]')) {
    if (element.querySelector('.icon')) continue;
    const name = element.dataset.icon;
    const fill = ['play','pause'].includes(name) ? 'currentColor' : 'none';
    element.insertAdjacentHTML('afterbegin', `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="${fill}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`);
  }
}
