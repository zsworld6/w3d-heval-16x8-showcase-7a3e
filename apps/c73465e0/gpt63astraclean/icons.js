const paths = {
  cube: 'M12 2 22 7.5v10L12 23 2 17.5v-10Z M2 7.5 12 13l10-5.5M12 13v10',
  pen: 'M4 16 17 3a3 3 0 0 1 4 4L8 20l-6 2Z M15 5l4 4M13 21h9',
  download: 'M12 2v13m-5-5 5 5 5-5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  pointer: 'M4 3 21 12l-7 2-3 7Z',
  move: 'M2 12h20m-3-3 3 3-3 3M5 9l-3 3 3 3M12 2v20m-3-3 3 3 3-3M9 5l3-3 3 3',
  rotate: 'M3 10a9 9 0 1 1 1 7M3 4v6h6',
  scale: 'M14 3h7v7m0-7L10 14M9 5H3v16h16v-6',
  copy: 'M9 9h12v12H9zM15 5V3H3v12h2',
  trash: 'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15m-9 4v7m4-7v7',
  database: 'M3 6a9 4 0 0 0 18 0 9 4 0 0 0-18 0v12a9 4 0 0 0 18 0V6M3 12a9 4 0 0 0 18 0',
  save: 'M3 3h14l4 4v14H3ZM7 3v6h9V3M7 21v-8h10v8',
  folder: 'M3 19V5q0-1 1-1h6l2 3h8v3M3 19l3-8h16l-3 9H3Z',
  layers: 'M2 7 12 2l10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  up: 'M6 15l6-6 6 6',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  fit: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  orbit: 'M4 13a9 5 0 1 0 1-3m-1-4v7l6-1M12 11v2',
  hand: 'M7 13V6a1.7 1.7 0 0 1 3.4 0v5-7a1.7 1.7 0 0 1 3.4 0v7-5a1.7 1.7 0 0 1 3.4 0v6-3a1.7 1.7 0 0 1 3.4 0v6q0 7-7 7h-2q-3 0-5-3l-4-7q1-3 4 1Z',
  mouse: 'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0ZM12 6v4',
  close: 'M5 5l14 14M5 19 19 5',
  eye: 'M2 12Q12-4 22 12 12 28 2 12ZM9 12a3 3 0 0 0 6 0 3 3 0 0 0-6 0',
  hidden: 'M2 2l20 20M6 7l-4 5q6 9 14 6M10 5q7-1 12 7l-3 4',
  house: 'M2 11 12 2l10 9M5 9v12h14V9M10 21v-7h4v7',
  tree: 'M12 2 5 11h3l-5 7h18l-5-7h3ZM12 18v4',
  flower:
    'M12 6C8-3 1 5 7 10c-9 0-5 10 2 6-1 9 9 7 6 0 8 4 11-7 2-6 7-6-2-12-5-4ZM10 11a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
  land: 'M2 19 10 5l5 8 3-4 5 10ZM7 11l3 2 3-2',
  sphere: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M2 12q10 8 20 0',
}
export const icon = (key) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`
document
  .querySelectorAll('[data-icon]')
  .forEach((element) => element.insertAdjacentHTML('afterbegin', icon(element.dataset.icon)))
