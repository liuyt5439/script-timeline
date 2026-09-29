/* ============================================================
   同步事件总线内核
   - 只负责按事件注册、退订与同步分发
   - 业务事件名称、参数和触发时机由调用者负责
   ============================================================ */
'use strict';

window.EventBus = (function () {
  function create() {
    const listeners = {};

    function on(eventName, listener) {
      (listeners[eventName] = listeners[eventName] || []).push(listener);
      return () => {
        listeners[eventName] = listeners[eventName].filter(fn => fn !== listener);
      };
    }

    function emit(eventName, data, ...args) {
      (listeners[eventName] || []).forEach(listener => {
        try { listener(data, ...args); }
        catch (error) { console.error(error); }
      });
    }

    return { on, emit };
  }

  return { create };
})();
