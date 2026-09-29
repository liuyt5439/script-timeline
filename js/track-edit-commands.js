'use strict';

window.TrackEditCommands = (function () {
  function create(options) {
    const model = options.model;
    const ownedFile = ownerFileId => {
      const file = options.getFile();
      return file && (!ownerFileId || file.id === ownerFileId) ? file : null;
    };
    function currentTrack(file, id) { return file && file.tracks.find(track => track.id === id) || null; }
    function rename(id, value, ownerFileId) {
      const file = ownedFile(ownerFileId), track = file && currentTrack(file, id), candidate = track && Object.assign({}, track);
      if (!candidate || !model.rename(candidate, value)) return false;
      options.mutate('重命名剧情线', () => { const current = currentTrack(ownedFile(ownerFileId), id); if (!current) throw Error('剧情线在提交前失效'); current.name = candidate.name; }); return true;
    }
    function setColor(id, value, ownerFileId) {
      const file = ownedFile(ownerFileId), track = file && currentTrack(file, id), candidate = track && Object.assign({}, track);
      if (!candidate || !model.setColor(candidate, value)) return false;
      options.mutate('更换剧情线颜色', () => { const current = currentTrack(ownedFile(ownerFileId), id); if (!current) throw Error('剧情线在提交前失效'); current.color = candidate.color; }); return true;
    }
    function move(id, direction, ownerFileId) {
      const file = ownedFile(ownerFileId); if (!file) return false;
      const candidate = file.tracks.map(track => Object.assign({}, track));
      if (!model.move(candidate, id, direction)) return false;
      const order = candidate.map(track => track.id);
      options.mutate('调整剧情线顺序', () => {
        const currentFile = ownedFile(ownerFileId); if (!currentFile) throw Error('活动文件在提交前改变');
        const byId = new Map(currentFile.tracks.map(track => [track.id, track])); currentFile.tracks.splice(0, currentFile.tracks.length, ...order.map(trackId => byId.get(trackId)));
      }); return true;
    }
    function setTimeScale(id, value, ownerFileId) {
      const file = ownedFile(ownerFileId), track = file && currentTrack(file, id), candidate = track && Object.assign({}, track);
      if (!candidate || !model.setTimeScale(candidate, value)) return false;
      options.mutate('设置剧情线时间比例', () => {
        if (!ownedFile(ownerFileId) || !currentTrack(options.getFile(), id)) throw Error('剧情线在提交前失效');
        options.setTimeScale(id, candidate.timeScale); // 保留旧低层 change，再由外层事务 commit 发送一次。
      }); return true;
    }
    function setSize(id, key, value, ownerFileId) {
      const file = ownedFile(ownerFileId), track = file && currentTrack(file, id), candidate = track && Object.assign({}, track);
      if (!candidate || !model.setSize(candidate, key, value)) return false;
      options.mutate('调整剧情线尺寸', () => { const current = currentTrack(ownedFile(ownerFileId), id); if (!current) throw Error('剧情线在提交前失效'); current[key] = candidate[key]; }); return true;
    }
    return { rename, setColor, move, setTimeScale, setSize };
  }
  return { create };
})();
