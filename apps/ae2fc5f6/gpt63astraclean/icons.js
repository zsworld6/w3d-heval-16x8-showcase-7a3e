const paths = {
  bot: 'M8 6.5h8q5 0 5 5v4q0 5-5 5H8q-5 0-5-5v-4q0-5 5-5M12 6V3m-1 0h2M8.5 12v3m7-3v3M1 12v3m22-3v3',
  sample: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  upload: 'M12 16V3m-5 5 5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  download: 'M12 3v13m-5-5 5 5 5-5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  cube: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  plus: 'M4 12h16M12 4v16', minus: 'M4 12h16',
  home: 'm3 10 9-8 9 8v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1z',
  mouse: 'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 6v4',
  heading: 'M3 11 21 3l-8 18-2-8z',
  list: 'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
  trash: 'M3 6h18M9 6V3h6v3m-10 0 1 14q0 1 2 1h8q2 0 2-1l1-14m-9 4v7m4-7v7',
  move: 'M12 21V3m-7 7 7-7 7 7',
  turn: 'M20 5v6h-6m6 0a8 8 0 1 0-2 7',
  jump: 'M2 18C6 1 15 1 21 17m-6-2 6 3 1-7',
  play: 'M6 4q0-2 2-1l13 8q1 1 0 2L8 21q-2 1-2-1z',
  reset: 'M4 5v6h6m-6 0a8 8 0 1 1 2 7',
  remove: 'm6 6 12 12M6 18 18 6'
};
export const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" fill="${name==='play'?'currentColor':'none'}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(node => node.outerHTML = icon(node.dataset.icon));
