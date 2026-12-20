// Original line icons on a 24-unit grid.
const glyphs = {
  plus:'M12 5v14M5 12h14', x:'M6 6l12 12M6 18L18 6',
  search:'M17 17l4 4M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
  book:'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15',
  save:'M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1Z',
  bag:'M3 7h18l-1 14H4L3 7Zm5 2V6a4 4 0 0 1 8 0v3',
  snow:'M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 3l3 3 3-3m0 18-3-3-3 3M3 10l4-1-1-4m12 14-1-4 4-1M6 19l1-4-4-1m18-4-4-1 1-4',
  pin:'M20 10q0 5-8 12-8-7-8-12a8 8 0 0 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  campus:'M2 9l10-6 10 6H2Zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20',
  down:'M6 9l6 6 6-6', left:'M20 12H4m7-7-7 7 7 7', right:'M4 12h16m-7-7 7 7-7 7',
  filters:'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
  sort:'M7 3v18m-4-4 4 4 4-4m6 4V3m-4 4 4-4 4 4',
  check:'M4 12l5 5 11-11',
  camera:'M4 6h4l2-3h4l2 3h4q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V8q0-2 2-2Zm12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  photo:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Zm-2 15 6-6 5 5 3-3 4 4M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
  refresh:'M20 10a8 8 0 1 0 0 5M20 4v6h-6',
  switch:'M3 7h18l-4-4M21 17H3l4 4',
  alert:'M12 8v5m0 3v.2M10 4Q12 1 14 4l8 14q1 3-2 3H4q-3 0-2-3Z',
  clock:'M12 6v6l4 2m5-2a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z',
  edit:'M4 15 16 3l5 5L9 20l-6 1 1-6Zm9-9 5 5',
  shield:'M12 2 3 6v4q0 7 9 12 9-5 9-12V6L12 2ZM8 12l3 3 5-6',
  tome:'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v15M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5M4 19.5A2.5 2.5 0 0 1 6.5 17H20',
  bell:'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',
  ne:'M7 17 17 7M17 17V7H7', funnel:'M4 6h16M7 12h10M10 18h4',
  swap:'M16 11l4-4-4-4M20 7H4M8 13l-4 4 4 4M4 17h16',
  leaf:'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z',
  cal:'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM16 2v4M8 2v4M3 10h18',
  send:'M22 2l-7 20-4-9-9-4 20-7ZM22 2 11 13',
  zoom:'M17 17l4 4M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM7 10.5h7M10.5 7v7',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
};
function icon(name, size=20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[name]}"/></svg>`;
}
