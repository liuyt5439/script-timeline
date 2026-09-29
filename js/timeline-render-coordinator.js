'use strict';

// Synchronous UI orchestration through injected ports. No work data ownership.
window.TimelineRenderCoordinator = (function () {
  function create(ports) {
    function full() {
      ports.layout();
      ports.ruler();
      ports.tracks();
      ports.flow('full');
      ports.playhead();
      ports.refreshed();
    }
    function tracksPreview() { ports.tracks(); ports.flow('preview'); }
    function linksPreview() { ports.flow('preview'); }
    function change(data, timelineActive = true) {
      if ((!data || !data.skipRefresh) && timelineActive) full();
    }
    return { full, tracksPreview, linksPreview, change };
  }
  return { create };
})();
