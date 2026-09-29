'use strict';

// Pure rules for editing existing tracks. No DOM, history or persistence.
window.TrackEditModel = (function () {
  const isNum = value => typeof value === 'number' && Number.isFinite(value);
  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
  const SIZE_LIMITS = Object.freeze({ laneH: Object.freeze([68, 160]), laneW: Object.freeze([148, 340]) });
  function rename(track, value) {
    const name = String(value == null ? '' : value).trim();
    if (!name || name === track.name) return false;
    track.name = name; return true;
  }
  function setColor(track, value) {
    const color = String(value == null ? '' : value);
    if (color === track.color) return false;
    track.color = color; return true;
  }
  function move(tracks, id, direction) {
    if (!Number.isInteger(direction) || Math.abs(direction) !== 1) return false;
    const i = tracks.findIndex(track => track.id === id), j = i + direction;
    if (i < 0 || j < 0 || j >= tracks.length) return false;
    const [track] = tracks.splice(i, 1); tracks.splice(j, 0, track); return true;
  }
  function setTimeScale(track, value) {
    if (!isNum(value) || value <= 0) return false;
    track.timeScale = clamp(value, .1, 10); return true;
  }
  function setSize(track, key, value) {
    const limits = SIZE_LIMITS[key];
    if (!limits || !isNum(value)) return false;
    const next = clamp(value, limits[0], limits[1]);
    if (track[key] === next) return false;
    track[key] = next; return true;
  }
  return { SIZE_LIMITS, rename, setColor, move, setTimeScale, setSize };
})();
