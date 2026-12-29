export const iconPaths={
  dashboard:'M3 12h4l3-7 4 14 3-7h4',
  recovery:'M20 12a8 8 0 1 1-8-8 7 7 0 0 0 8 8Z',
  overview:'M3 3h8v8H3V3Zm10 0h8v5h-8V3ZM3 13h8v8H3v-8Zm10-3h8v11h-8V10Z',
  brain:'M12 5c-3-4-8-1-8 3-3 2-2 6 0 7 0 4 5 6 8 3m0-13c3-4 8-1 8 3 3 2 2 6 0 7 0 4-5 6-8 3V5Z',
  sports:'M2 12h4l3-8 5 16 3-8h5',
  workouts:'M4 7v10m3-12v14m10-14v14m3-12v10M7 12h10',
  integrations:'M8 8 5 5m11 11 3 3M8 16l8-8m-8 8-3-3 8-8 6 6-8 8-3-3Z',
  goals:'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12l8-8m-4 0h4v4',
  records:'M8 3h8v5c0 3-2 5-4 5s-4-2-4-5V3Zm0 2H4v2c0 3 2 5 5 5m7-7h4v2c0 3-2 5-5 5m-3 1v5m-4 3h8m-6-3h4',
  active:'M13 2 4 14h7l-1 8 10-13h-7l0-7Z',
  achieved:'M12 3 4 6v6c0 5 4 8 8 10 4-2 8-5 8-10V6l-8-3Zm-4 9 3 3 5-6',
  progress:'M4 19V5m0 14h16M7 15l4-5 4 3 5-8'
};
export function icon(name,size=22){
  const path=iconPaths[name] || iconPaths.dashboard;
  return `<svg class="ldr-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}
