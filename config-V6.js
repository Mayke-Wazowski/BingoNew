/**
 * BINGO 75 V6 — Configuração Centralizada + Sync Offline-First (4 Camadas)
 * Projeto Firebase: bingo-f3c70
 * Nó raiz: bingo_evento
 *
 * ATENÇÃO ANTES DE SUBIR PARA PRODUÇÃO:
 * 1) Confira a propriedade apiKey abaixo no Console do Firebase
 *    (Configurações do Projeto > Seus apps > SDK setup).
 *    A chave recuperada do histórico possui 38 caracteres; chaves Firebase
 *    padrão costumam ter 39 caracteres. Verifique se não falta 1 caractere.
 * 2) No Firebase Realtime Database > Regras, libere leitura/escrita em "bingo_evento"
 *    (use o arquivo regras-firebase-V6.json incluído no pacote).
 */
(function () {
  "use strict";

  const APP_VERSION = "V6";

  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyAp4EBY4Zht5GZyQ84LFWQwe_5qFbRQlC",
    authDomain: "bingo-f3c70.firebaseapp.com",
    databaseURL: "https://bingo-f3c70-default-rtdb.firebaseio.com",
    projectId: "bingo-f3c70",
    storageBucket: "bingo-f3c70.firebasestorage.app",
    messagingSenderId: "369483725430",
    appId: "1:369483725430:web:cb9167aebc6b64693a7d57"
  };

  const DB_ROOT = "bingo_evento";

  const STORAGE_KEYS = {
    state: "bingo75_state_V6",
    queue: "bingo75_queue_V6",
    pending: "bingo75_pending_V6",
    muted: "bingo75_muted_V6",
    participantsDraft: "bingo75_participants_draft_V6"
  };

  const IDB_NAME = "bingo75_idb_V6";
  const IDB_VERSION = 1;
  const MAX_APPLIED_OPS = 80;
  const BROADCAST_CHANNEL_NAME = "bingo75_sync_V6";

  const BINGO_PALETTE = {
    B: { letter: "B", min: 1, max: 15, hex: "#2563eb", light: "#60a5fa", dark: "#1e3a8a", rgb: "37, 99, 235" },
    I: { letter: "I", min: 16, max: 30, hex: "#dc2626", light: "#f87171", dark: "#7f1d1d", rgb: "220, 38, 38" },
    N: { letter: "N", min: 31, max: 45, hex: "#16a34a", light: "#4ade80", dark: "#14532d", rgb: "22, 163, 74" },
    G: { letter: "G", min: 46, max: 60, hex: "#d97706", light: "#fbbf24", dark: "#78350f", rgb: "217, 119, 6" },
    O: { letter: "O", min: 61, max: 75, hex: "#9333ea", light: "#c084fc", dark: "#581c87", rgb: "147, 51, 234" }
  };

  const LETTERS = ["B", "I", "N", "G", "O"];

  // ---------------------------------------------------------------------------
  // Helpers gerais
  // ---------------------------------------------------------------------------
  function getLetter(num) {
    const n = parseInt(num, 10);
    if (isNaN(n) || n < 1 || n > 75) return "";
    if (n <= 15) return "B";
    if (n <= 30) return "I";
    if (n <= 45) return "N";
    if (n <= 60) return "G";
    return "O";
  }

  function getPalette(num) {
    const l = getLetter(num);
    return l
      ? BINGO_PALETTE[l]
      : { letter: "", min: 0, max: 0, hex: "#334155", light: "#64748b", dark: "#0f172a", rgb: "51, 65, 85" };
  }

  function getColor(num) {
    return getPalette(num).hex;
  }

  function pad2(num) {
    const n = parseInt(num, 10);
    if (isNaN(n) || n < 1 || n > 75) return "--";
    return n < 10 ? "0" + n : String(n);
  }

  function formatBall(num) {
    const l = getLetter(num);
    if (!l) return "--";
    return l + "-" + pad2(num);
  }

  function generateOpId() {
    return "op_" + Date.now() + "_" + Math.random().toString(36).slice(2, 9);
  }

  function normalizeNumberArray(raw) {
    if (!raw) return [];
    const arr = Array.isArray(raw) ? raw : Object.values(raw);
    const seen = {};
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const v = parseInt(arr[i], 10);
      if (!isNaN(v) && v >= 1 && v <= 75 && !seen[v]) {
        seen[v] = true;
        out.push(v);
      }
    }
    return out;
  }

  function normalizeParticipants(raw) {
    if (!raw) return [];
    // V6: limite rígido de 12 participantes (dados do Firebase são não-confiáveis)
    const arr = (Array.isArray(raw) ? raw : Object.values(raw)).slice(0, 12);
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const item = arr[i];
      if (!item || typeof item !== "object") continue;
      const nome = String(item.nome || ("Participante " + (i + 1))).trim().slice(0, 28);
      const numero = parseInt(item.numero, 10);
      out.push({
        nome: nome || ("Participante " + (i + 1)),
        numero: (!isNaN(numero) && numero >= 1 && numero <= 75) ? numero : null
      });
    }
    return out;
  }

  function normalizeAppliedOps(raw) {
    if (!raw) return [];
    const arr = Array.isArray(raw) ? raw : Object.values(raw);
    return arr.filter((x) => typeof x === "string" && x.length > 0).slice(-MAX_APPLIED_OPS);
  }

  function defaultState() {
    return {
      modo: "bingo",
      bolaAtual: null,
      sorteadas: [],
      ultimaAtualizacao: 0,
      resetToken: 0,
      ultimaAcao: "init",
      appliedOps: [],
      desempate: {
        status: "idle",
        participantes: [],
        vencedorIndice: null,
        vencedorNumero: null,
        iniciadoEm: null,
        duracaoSegundos: 5,
        rodadaId: 0
      }
    };
  }

  function normalizeState(raw) {
    const base = defaultState();
    if (!raw || typeof raw !== "object") return base;
    const sorteadas = normalizeNumberArray(raw.sorteadas);
    let bolaAtual = parseInt(raw.bolaAtual, 10);
    if (isNaN(bolaAtual) || bolaAtual < 1 || bolaAtual > 75 || sorteadas.indexOf(bolaAtual) === -1) {
      bolaAtual = sorteadas.length ? sorteadas[sorteadas.length - 1] : null;
    }
    const rawD = raw.desempate && typeof raw.desempate === "object" ? raw.desempate : {};
    const participantes = normalizeParticipants(rawD.participantes);
    const validStatus = ["idle", "preparado", "contagem", "revelado"];
    const status = validStatus.indexOf(rawD.status) >= 0 ? rawD.status : "idle";
    return {
      modo: raw.modo === "desempate" ? "desempate" : "bingo",
      bolaAtual: bolaAtual,
      sorteadas: sorteadas,
      ultimaAtualizacao: Number(raw.ultimaAtualizacao) || 0,
      resetToken: Number(raw.resetToken) || 0,
      ultimaAcao: typeof raw.ultimaAcao === "string" ? raw.ultimaAcao : "sync",
      appliedOps: normalizeAppliedOps(raw.appliedOps),
      desempate: {
        status: status,
        participantes: participantes,
        vencedorIndice: typeof rawD.vencedorIndice === "number" ? rawD.vencedorIndice : null,
        vencedorNumero: typeof rawD.vencedorNumero === "number" ? rawD.vencedorNumero : null,
        iniciadoEm: typeof rawD.iniciadoEm === "number" ? rawD.iniciadoEm : null,
        duracaoSegundos: Number(rawD.duracaoSegundos) || 5,
        rodadaId: Number(rawD.rodadaId) || 0
      }
    };
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function safeStorageGet(store, key, fallback) {
    try {
      const v = store.getItem(key);
      return v === null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function safeStorageSet(store, key, val) {
    try {
      store.setItem(key, val);
      return true;
    } catch (e) {
      return false;
    }
  }

  function safeJsonParse(str, fallback) {
    try {
      return JSON.parse(str);
    } catch (e) {
      return fallback;
    }
  }

  function requestFullscreen(el) {
    const target = el || document.documentElement;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      const fn = target.requestFullscreen || target.webkitRequestFullscreen || target.msRequestFullscreen;
      if (fn) {
        try {
          return Promise.resolve(fn.call(target));
        } catch (e) {
          return Promise.resolve();
        }
      }
    } else {
      const fn = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
      if (fn) {
        try {
          return Promise.resolve(fn.call(document));
        } catch (e) {
          return Promise.resolve();
        }
      }
    }
    return Promise.resolve();
  }

  function isFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    if (location.protocol !== "https:" && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
      return;
    }
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw-V6.js").catch(function () {});
    });
  }

  // ---------------------------------------------------------------------------
  // Redutor puro e idempotente (usado tanto offline quanto em transaction())
  // V6: operações sem efeito não alteram o estado; operações criadas antes de um
  // RESET ("epoch" antigo, ex.: fila offline) são descartadas.
  // ---------------------------------------------------------------------------
  function applyOperationToState(rawState, op) {
    const state = normalizeState(rawState);
    if (!op || typeof op.opId !== "string" || !op.opId) return state;

    // Idempotência: se opId já foi aplicado, não duplica
    if (state.appliedOps.indexOf(op.opId) !== -1) return state;

    const now = (typeof op.timestamp === "number" && isFinite(op.timestamp)) ? op.timestamp : Date.now();
    const next = clone(state);
    next.appliedOps.push(op.opId);
    if (next.appliedOps.length > MAX_APPLIED_OPS) {
      next.appliedOps = next.appliedOps.slice(-MAX_APPLIED_OPS);
    }

    // Ação "velha" de antes de um reinício: ignora (apenas registra o opId)
    if (typeof op.epoch === "number" && op.epoch < state.resetToken) {
      return next;
    }

    let effective = true;

    switch (op.type) {
      case "DRAW_SEND": {
        const num = parseInt(op.numero, 10);
        if (!isNaN(num) && num >= 1 && num <= 75 && next.sorteadas.indexOf(num) === -1) {
          next.sorteadas.push(num);
          next.bolaAtual = num;
          next.modo = "bingo";
          next.ultimaAcao = "draw";
        } else {
          effective = false; // número inválido ou repetido
        }
        break;
      }

      case "UNDO": {
        const last = next.sorteadas.length ? next.sorteadas[next.sorteadas.length - 1] : null;
        const expected = (op.expectedLast === undefined || op.expectedLast === null) ? last : op.expectedLast;
        if (last !== null && last === expected) {
          next.sorteadas.pop();
          next.bolaAtual = next.sorteadas.length ? next.sorteadas[next.sorteadas.length - 1] : null;
          next.modo = "bingo";
          next.ultimaAcao = "undo";
        } else {
          effective = false;
        }
        break;
      }

      case "RESET": {
        const fresh = defaultState();
        fresh.resetToken = (state.resetToken || 0) + 1;
        fresh.ultimaAtualizacao = Math.max(state.ultimaAtualizacao, now);
        fresh.ultimaAcao = "reset";
        fresh.appliedOps = next.appliedOps;
        return fresh;
      }

      case "PREPARE_TIEBREAK": {
        const parts = normalizeParticipants(op.participantes);
        let ok = parts.length >= 2;
        const seen = {};
        for (let i = 0; ok && i < parts.length; i++) {
          const nmr = parts[i].numero;
          if (nmr === null || seen[nmr]) ok = false; // pedras precisam existir e ser únicas
          else seen[nmr] = true;
        }
        if (ok) {
          let maxVal = -1;
          let winIdx = 0;
          for (let i = 0; i < parts.length; i++) {
            if (parts[i].numero > maxVal) {
              maxVal = parts[i].numero;
              winIdx = i;
            }
          }
          next.modo = "desempate";
          next.ultimaAcao = "tiebreak_prepare";
          next.desempate = {
            status: "preparado",
            participantes: parts,
            vencedorIndice: winIdx,
            vencedorNumero: maxVal,
            iniciadoEm: null,
            duracaoSegundos: Math.min(30, Math.max(1, Number(op.duracaoSegundos) || 5)),
            rodadaId: (next.desempate.rodadaId || 0) + 1
          };
        } else {
          effective = false;
        }
        break;
      }

      case "START_COUNTDOWN": {
        // V6: só inicia a partir de "preparado" (impede reiniciar a contagem depois de revelar)
        if (next.desempate.participantes.length >= 2 && next.desempate.status === "preparado") {
          next.modo = "desempate";
          next.ultimaAcao = "tiebreak_countdown";
          next.desempate.status = "contagem";
          next.desempate.iniciadoEm = (typeof op.iniciadoEm === "number" && isFinite(op.iniciadoEm)) ? op.iniciadoEm : now;
          next.desempate.duracaoSegundos = Math.min(30, Math.max(1, Number(op.duracaoSegundos) || 5));
        } else {
          effective = false;
        }
        break;
      }

      case "REVEAL_TIEBREAK": {
        // V6: só revela se estiver em contagem e for a mesma rodada
        const sameRound = (op.rodadaId === undefined || op.rodadaId === null || op.rodadaId === next.desempate.rodadaId);
        if (next.desempate.participantes.length >= 2 && next.desempate.status === "contagem" && sameRound) {
          next.modo = "desempate";
          next.ultimaAcao = "tiebreak_reveal";
          next.desempate.status = "revelado";
        } else {
          effective = false;
        }
        break;
      }

      case "RETURN_BINGO": {
        if (next.modo !== "bingo" || next.desempate.status !== "idle") {
          next.modo = "bingo";
          next.ultimaAcao = "return_bingo";
        } else {
          effective = false;
        }
        break;
      }

      default:
        effective = false;
        break;
    }

    // Sempre que o telão estiver (ou voltar) no bingo normal, o desempate é encerrado de vez:
    // contagem/revelação atrasadas (do telão ou de outro painel) não puxam mais para o desempate.
    if (next.modo === "bingo" && next.desempate && next.desempate.status !== "idle") {
      const keepRound = next.desempate.rodadaId || 0;
      next.desempate = defaultState().desempate;
      next.desempate.rodadaId = keepRound;
    }

    if (!effective) {
      const unchanged = clone(state);
      unchanged.appliedOps = next.appliedOps;
      return unchanged;
    }

    next.ultimaAtualizacao = Math.max(state.ultimaAtualizacao, now);
    return next;
  }

  // ---------------------------------------------------------------------------
  // Camada 2: IndexedDB Backup (assíncrono e resiliente)
  // ---------------------------------------------------------------------------
  function openIdb() {
    return new Promise(function (resolve) {
      if (!window.indexedDB) {
        resolve(null);
        return;
      }
      try {
        const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = function (e) {
          const db = e.target.result;
          if (!db.objectStoreNames.contains("kv")) {
            db.createObjectStore("kv");
          }
        };
        req.onsuccess = function (e) {
          resolve(e.target.result);
        };
        req.onerror = function () {
          resolve(null);
        };
      } catch (e) {
        resolve(null);
      }
    });
  }

  let idbPromise = null;
  function getIdb() {
    if (!idbPromise) idbPromise = openIdb();
    return idbPromise;
  }

  function idbSet(key, value) {
    return getIdb().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction("kv", "readwrite");
          tx.objectStore("kv").put(value, key);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (e) {
          resolve(false);
        }
      });
    });
  }

  function idbGet(key) {
    return getIdb().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction("kv", "readonly");
          const req = tx.objectStore("kv").get(key);
          req.onsuccess = function () { resolve(req.result !== undefined ? req.result : null); };
          req.onerror = function () { resolve(null); };
        } catch (e) {
          resolve(null);
        }
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Firebase Init & Relógio do Servidor (serverTimeOffset)
  // ---------------------------------------------------------------------------
  let firebaseHandle = null;
  let serverTimeOffset = 0;

  // V6: o SDK é carregado dinamicamente, com timeout. Se a internet estiver fora,
  // a página inicia imediatamente em modo local e tenta de novo em segundo plano.
  const SDK_URLS = [
    "https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js",
    "https://www.gstatic.com/firebasejs/9.23.0/firebase-database-compat.js"
  ];
  let sdkPromise = null;

  function loadScriptOnce(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      const s = document.createElement("script");
      s.src = url;
      s.async = false;
      const t = setTimeout(function () {
        s.onload = s.onerror = null;
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error("timeout"));
      }, timeoutMs);
      s.onload = function () { clearTimeout(t); resolve(); };
      s.onerror = function () {
        clearTimeout(t);
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error("erro de rede"));
      };
      document.head.appendChild(s);
    });
  }

  function loadFirebaseSdk() {
    if (window.firebase && window.firebase.database) return Promise.resolve();
    if (sdkPromise) return sdkPromise;
    sdkPromise = SDK_URLS.reduce(function (p, url) {
      return p.then(function () { return loadScriptOnce(url, 12000); });
    }, Promise.resolve()).then(function () {
      if (!window.firebase || !window.firebase.database) throw new Error("SDK incompleto");
    }).catch(function (e) {
      sdkPromise = null;
      throw e;
    });
    return sdkPromise;
  }

  function initFirebase() {
    if (firebaseHandle && firebaseHandle.ok) return firebaseHandle;
    try {
      if (typeof window.firebase === "undefined" || !window.firebase.initializeApp) {
        throw new Error("SDK do Firebase não carregou (modo local/offline ativo).");
      }
      if (!window.firebase.apps || window.firebase.apps.length === 0) {
        window.firebase.initializeApp(FIREBASE_CONFIG);
      }
      const db = window.firebase.database();
      const rootRef = db.ref(DB_ROOT);
      const connectedRef = db.ref(".info/connected");
      const offsetRef = db.ref(".info/serverTimeOffset");
      offsetRef.on("value", function (snap) {
        const v = Number(snap.val());
        if (!isNaN(v)) serverTimeOffset = v;
      }, function () {});
      firebaseHandle = {
        ok: true,
        db: db,
        rootRef: rootRef,
        connectedRef: connectedRef,
        offsetRef: offsetRef,
        error: null
      };
      return firebaseHandle;
    } catch (err) {
      firebaseHandle = {
        ok: false,
        db: null,
        rootRef: null,
        connectedRef: null,
        offsetRef: null,
        error: err && err.message ? err.message : String(err)
      };
      return firebaseHandle;
    }
  }

  function getServerNow() {
    return Date.now() + serverTimeOffset;
  }

  // ---------------------------------------------------------------------------
  // Store Unificado Offline-First (4 Camadas: localStorage + IndexedDB + FIFO + transaction())
  // ---------------------------------------------------------------------------
  function createSyncStore() {
    let currentState = normalizeState(safeJsonParse(safeStorageGet(localStorage, STORAGE_KEYS.state, "null"), null));
    let queue = safeJsonParse(safeStorageGet(localStorage, STORAGE_KEYS.queue, "[]"), []);
    if (!Array.isArray(queue)) queue = [];

    let firebaseConnected = false;
    let firebaseError = null;
    let flushing = false;
    let retryTimer = null;
    let retryDelay = 1200;

    const stateListeners = [];
    const statusListeners = [];

    let bc = null;
    try {
      if ("BroadcastChannel" in window) {
        bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        bc.onmessage = function (ev) {
          if (!ev || !ev.data) return;
          if (ev.data.type === "STATE_UPDATED" && ev.data.state) {
            const incoming = normalizeState(ev.data.state);
            if (shouldAcceptRemoteState(incoming)) {
              currentState = incoming;
              persistState(currentState, false);
              emitState(currentState, "broadcast");
            }
          }
        };
      }
    } catch (e) {
      bc = null;
    }

    function shouldAcceptRemoteState(incoming) {
      if (incoming.resetToken > currentState.resetToken) return true;
      if (incoming.resetToken < currentState.resetToken) return false;
      if (incoming.ultimaAtualizacao >= currentState.ultimaAtualizacao) return true;
      return false;
    }

    function persistState(state, broadcast) {
      safeStorageSet(localStorage, STORAGE_KEYS.state, JSON.stringify(state));
      idbSet("state", state);
      if (broadcast && bc) {
        try {
          bc.postMessage({ type: "STATE_UPDATED", state: state });
        } catch (e) {}
      }
    }

    function persistQueue(q) {
      safeStorageSet(localStorage, STORAGE_KEYS.queue, JSON.stringify(q));
      idbSet("queue", q);
      emitStatus();
    }

    function emitState(state, source) {
      for (let i = 0; i < stateListeners.length; i++) {
        try { stateListeners[i](clone(state), source); } catch (e) {}
      }
    }

    function getStatusSnapshot() {
      return {
        firebaseConnected: firebaseConnected,
        browserOnline: typeof navigator !== "undefined" ? navigator.onLine !== false : true,
        queueLength: queue.length,
        flushing: flushing,
        error: firebaseError,
        serverTimeOffset: serverTimeOffset
      };
    }

    function emitStatus() {
      const snap = getStatusSnapshot();
      for (let i = 0; i < statusListeners.length; i++) {
        try { statusListeners[i](snap); } catch (e) {}
      }
    }

    function replayQueueOver(baseState) {
      let s = normalizeState(baseState);
      for (let i = 0; i < queue.length; i++) {
        s = applyOperationToState(s, queue[i]);
      }
      return s;
    }

    function scheduleRetry() {
      if (retryTimer) return;
      if (!queue.length) return;
      retryTimer = setTimeout(function () {
        retryTimer = null;
        flushQueue();
      }, retryDelay);
      retryDelay = Math.min(retryDelay * 1.6, 15000);
    }

    function flushQueue() {
      if (flushing || !queue.length) return Promise.resolve();
      const h = initFirebase();
      if (!h.ok || !firebaseConnected) {
        scheduleRetry();
        return Promise.resolve();
      }
      flushing = true;
      emitStatus();

      const nextOp = queue[0];
      return new Promise(function (resolve) {
        let settled = false;
        const done = function (ok, committedState, errMsg) {
          if (settled) return;
          settled = true;
          flushing = false;
          if (ok) {
            queue = queue.filter(function (o) { return o.opId !== nextOp.opId; });
            retryDelay = 1200;
            persistQueue(queue);
            if (committedState) {
              const merged = replayQueueOver(committedState);
              currentState = merged;
              persistState(currentState, true);
              emitState(currentState, "firebase_tx");
            }
            if (queue.length) {
              setTimeout(flushQueue, 80);
            }
          } else {
            if (errMsg) firebaseError = errMsg;
            emitStatus();
            scheduleRetry();
          }
          resolve();
        };

        const timeoutId = setTimeout(function () {
          done(false, null, "Tempo limite ao sincronizar com o Firebase.");
        }, 7000);

        try {
          h.rootRef.transaction(
            function (remoteVal) {
              return applyOperationToState(remoteVal, nextOp);
            },
            function (error, committed, snapshot) {
              clearTimeout(timeoutId);
              if (error) {
                done(false, null, error.message || "Falha na transação Firebase.");
                return;
              }
              if (committed) {
                done(true, snapshot ? snapshot.val() : null, null);
              } else {
                // Já estava idêntico/sem mudança: remove da fila para não travar
                done(true, snapshot ? snapshot.val() : null, null);
              }
            },
            false
          );
        } catch (err) {
          clearTimeout(timeoutId);
          done(false, null, err && err.message ? err.message : String(err));
        }
      });
    }

    function dispatch(type, payload) {
      const op = Object.assign({}, payload || {}, {
        opId: generateOpId(),
        type: type,
        timestamp: getServerNow(),
        epoch: currentState.resetToken
      });

      // Aplica otimisticamente nas Camadas 1, 2 e BroadcastChannel
      currentState = applyOperationToState(currentState, op);
      persistState(currentState, true);
      queue.push(op);
      persistQueue(queue);
      emitState(currentState, "local_op");

      // Dispara sincronização na Camada 4 (Firebase transaction)
      flushQueue();
      return op;
    }

    function clearQueue() {
      queue = [];
      retryDelay = 1200;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      persistQueue(queue);
    }

    // Restaura backup mais recente do IndexedDB (Camada 2) se localStorage estiver vazio/antigo
    Promise.all([idbGet("state"), idbGet("queue")]).then(function (results) {
      const idbState = results[0] ? normalizeState(results[0]) : null;
      const idbQueue = Array.isArray(results[1]) ? results[1] : null;
      let changed = false;

      if (idbQueue && idbQueue.length > 0 && queue.length === 0) {
        queue = idbQueue;
        safeStorageSet(localStorage, STORAGE_KEYS.queue, JSON.stringify(queue));
        changed = true;
      }

      if (idbState && shouldAcceptRemoteState(idbState) && (
        idbState.ultimaAtualizacao > currentState.ultimaAtualizacao ||
        idbState.resetToken > currentState.resetToken
      )) {
        currentState = replayQueueOver(idbState);
        safeStorageSet(localStorage, STORAGE_KEYS.state, JSON.stringify(currentState));
        emitState(currentState, "idb_restore");
      }

      if (changed) {
        emitStatus();
        flushQueue();
      }
    });

    // Fallback de sincronização entre abas via evento storage
    window.addEventListener("storage", function (ev) {
      if (ev.key === STORAGE_KEYS.state && ev.newValue) {
        const incoming = normalizeState(safeJsonParse(ev.newValue, null));
        if (shouldAcceptRemoteState(incoming)) {
          currentState = incoming;
          emitState(currentState, "storage_event");
        }
      } else if (ev.key === STORAGE_KEYS.queue) {
        const q = safeJsonParse(ev.newValue || "[]", []);
        if (Array.isArray(q)) {
          queue = q;
          emitStatus();
        }
      }
    });

    window.addEventListener("online", function () {
      emitStatus();
      flushQueue();
    });
    window.addEventListener("offline", function () {
      emitStatus();
    });

    // Conecta ao Firebase RTDB (V6: assíncrono — só anexa quando o SDK estiver carregado)
    let attached = false;
    let sdkRetryTimer = null;

    function attachFirebase() {
      if (attached) return true;
      const h = initFirebase();
      if (!h.ok) {
        firebaseConnected = false;
        firebaseError = h.error;
        emitStatus();
        return false;
      }
      attached = true;

      h.connectedRef.on(
        "value",
        function (snap) {
          firebaseConnected = Boolean(snap.val());
          if (firebaseConnected) {
            firebaseError = null;
            retryDelay = 1200;
            flushQueue();
          }
          emitStatus();
        },
        function (err) {
          firebaseConnected = false;
          firebaseError = err && err.message ? err.message : "Erro de conexão Firebase";
          emitStatus();
        }
      );

      h.rootRef.on(
        "value",
        function (snap) {
          const val = snap.val();
          if (!val) return;
          const remote = normalizeState(val);
          // Reaplica fila local pendente em cima do estado remoto para nunca perder ações offline
          const merged = queue.length ? replayQueueOver(remote) : remote;
          currentState = merged;
          persistState(currentState, false);
          emitState(currentState, "firebase_value");
        },
        function (err) {
          firebaseError = err && err.message ? err.message : "Falha de leitura Firebase (verifique regras/apiKey).";
          emitStatus();
        }
      );
      return true;
    }

    function ensureFirebase() {
      if (attachFirebase()) return;
      loadFirebaseSdk().then(function () {
        attachFirebase();
      }).catch(function () {
        firebaseError = "SDK do Firebase indisponível (sem internet?). Modo local ativo.";
        emitStatus();
        clearTimeout(sdkRetryTimer);
        sdkRetryTimer = setTimeout(ensureFirebase, 10000);
      });
    }
    window.addEventListener("online", function () { if (!attached) ensureFirebase(); });
    ensureFirebase();

    return {
      getState: function () { return clone(currentState); },
      getStatus: getStatusSnapshot,
      getQueueLength: function () { return queue.length; },
      onState: function (cb) {
        stateListeners.push(cb);
        cb(clone(currentState), "init");
        return function () {
          const idx = stateListeners.indexOf(cb);
          if (idx >= 0) stateListeners.splice(idx, 1);
        };
      },
      onStatus: function (cb) {
        statusListeners.push(cb);
        cb(getStatusSnapshot());
        return function () {
          const idx = statusListeners.indexOf(cb);
          if (idx >= 0) statusListeners.splice(idx, 1);
        };
      },
      dispatch: dispatch,
      flushQueue: flushQueue,
      clearQueue: clearQueue
    };
  }

  // ---------------------------------------------------------------------------
  // Motor de Áudio Sintetizado (Web Audio API) — zero arquivos externos
  // ---------------------------------------------------------------------------
  function createAudioEngine(pagePrefix) {
    const muteKey = STORAGE_KEYS.muted + "_" + (pagePrefix || "global");
    let ctx = null;
    let muted = safeStorageGet(localStorage, muteKey, "0") === "1";

    function ensureContext() {
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        try {
          ctx = new AudioCtx();
        } catch (e) {
          return null;
        }
      }
      if (ctx.state === "suspended") {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    function unlock() {
      const c = ensureContext();
      if (!c) return false;
      try {
        const buffer = c.createBuffer(1, 1, 22050);
        const src = c.createBufferSource();
        src.buffer = buffer;
        src.connect(c.destination);
        src.start(0);
      } catch (e) {}
      return c.state === "running";
    }

    function tone(freq, duration, type, volume, startDelay, endFreq) {
      if (muted) return;
      const c = ensureContext();
      if (!c) return;
      const t0 = c.currentTime + (startDelay || 0);
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + duration);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(volume || 0.18, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    }

    function playTick() {
      tone(520 + Math.random() * 140, 0.045, "triangle", 0.09, 0, 260);
    }

    function playRoulette(durationMs) {
      if (muted) return;
      const total = durationMs || 680;
      const steps = 9;
      for (let i = 0; i < steps; i++) {
        const delay = (i / steps) * (total / 1000) * Math.pow(0.95 + i * 0.04, 1.1);
        tone(440 + (i % 4) * 90, 0.042, "triangle", 0.08, delay, 240);
      }
    }

    function playReveal(num) {
      const letter = getLetter(num);
      const baseMap = { B: 523.25, I: 587.33, N: 659.25, G: 698.46, O: 783.99 };
      const f = baseMap[letter] || 523.25;
      tone(f, 0.22, "triangle", 0.18, 0);
      tone(f * 1.25, 0.34, "sine", 0.16, 0.09);
      tone(f * 1.5, 0.45, "sine", 0.14, 0.18);
    }

    function playCountdownBeep(isFinal) {
      if (isFinal) {
        tone(1046.5, 0.38, "triangle", 0.22, 0, 1318.5);
      } else {
        tone(660, 0.14, "sine", 0.16, 0);
      }
    }

    function playWinnerFanfare() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
      const delays = [0, 0.11, 0.22, 0.33, 0.52, 0.64];
      const durs = [0.16, 0.16, 0.16, 0.24, 0.16, 0.55];
      for (let i = 0; i < notes.length; i++) {
        tone(notes[i], durs[i], "triangle", 0.19, delays[i]);
      }
    }

    function playError() {
      tone(220, 0.12, "sawtooth", 0.1, 0, 175);
      tone(175, 0.18, "sawtooth", 0.1, 0.13, 140);
    }

    function setMuted(flag) {
      muted = Boolean(flag);
      safeStorageSet(localStorage, muteKey, muted ? "1" : "0");
      return muted;
    }

    function toggleMute() {
      return setMuted(!muted);
    }

    function isMuted() {
      return muted;
    }

    return {
      unlock: unlock,
      playTick: playTick,
      playRoulette: playRoulette,
      playReveal: playReveal,
      playCountdownBeep: playCountdownBeep,
      playWinnerFanfare: playWinnerFanfare,
      playError: playError,
      setMuted: setMuted,
      toggleMute: toggleMute,
      isMuted: isMuted
    };
  }

  // ---------------------------------------------------------------------------
  // Animação leve de confetes em Canvas (sem dependências externas)
  // ---------------------------------------------------------------------------
  function createConfettiEngine(canvasEl) {
    let rafId = null;
    let particles = [];

    function resize() {
      if (!canvasEl) return;
      canvasEl.width = window.innerWidth;
      canvasEl.height = window.innerHeight;
    }

    function stop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (canvasEl) {
        const ctx = canvasEl.getContext("2d");
        if (ctx) ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
      }
      particles = [];
    }

    function launch(durationMs) {
      if (!canvasEl) return;
      stop();
      resize();
      const colors = ["#fbbf24", "#2563eb", "#dc2626", "#16a34a", "#9333ea", "#38bdf8", "#f8fafc"];
      const count = 140;
      particles = [];
      for (let i = 0; i < count; i++) {
        particles.push({
          x: Math.random() * canvasEl.width,
          y: -20 - Math.random() * canvasEl.height * 0.5,
          w: 7 + Math.random() * 8,
          h: 4 + Math.random() * 6,
          vx: (Math.random() - 0.5) * 4.5,
          vy: 2.5 + Math.random() * 4.2,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.2,
          color: colors[i % colors.length]
        });
      }
      const ctx = canvasEl.getContext("2d");
      const endAt = Date.now() + (durationMs || 5500);

      function step() {
        if (!ctx) return;
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        const alive = Date.now() < endAt;
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          p.rot += p.vrot;
          if (p.y > canvasEl.height + 20 && alive) {
            p.y = -15;
            p.x = Math.random() * canvasEl.width;
          }
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
        if (alive || particles.some((p) => p.y < canvasEl.height + 25)) {
          rafId = requestAnimationFrame(step);
        } else {
          stop();
        }
      }
      rafId = requestAnimationFrame(step);
    }

    window.addEventListener("resize", resize);
    return { launch: launch, stop: stop };
  }

  // Sorteio criptograficamente seguro de N pedras únicas (1..75) — V6: sem viés de módulo
  function secureRandInt(maxExclusive) {
    if (window.crypto && window.crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      const limit = Math.floor(4294967296 / maxExclusive) * maxExclusive;
      let x;
      do {
        window.crypto.getRandomValues(arr);
        x = arr[0];
      } while (x >= limit);
      return x % maxExclusive;
    }
    return Math.floor(Math.random() * maxExclusive);
  }

  function drawUniqueStones(count, exclude) {
    const blocked = {};
    if (Array.isArray(exclude)) {
      for (let i = 0; i < exclude.length; i++) blocked[exclude[i]] = true;
    }
    const pool = [];
    for (let n = 1; n <= 75; n++) {
      if (!blocked[n]) pool.push(n);
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = secureRandInt(i + 1);
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return pool.slice(0, count);
  }

  window.BINGO_CONFIG = {
    version: APP_VERSION,
    projectTitle: "BINGO 75",
    dbRoot: DB_ROOT,
    firebaseConfig: FIREBASE_CONFIG,
    storageKeys: STORAGE_KEYS,
    palette: BINGO_PALETTE,
    letters: LETTERS
  };

  window.BINGO_UTILS = {
    getLetter: getLetter,
    getPalette: getPalette,
    getColor: getColor,
    pad2: pad2,
    formatBall: formatBall,
    normalizeNumberArray: normalizeNumberArray,
    normalizeParticipants: normalizeParticipants,
    defaultState: defaultState,
    normalizeState: normalizeState,
    applyOperationToState: applyOperationToState,
    initFirebase: initFirebase,
    getServerNow: getServerNow,
    createSyncStore: createSyncStore,
    createAudioEngine: createAudioEngine,
    createConfettiEngine: createConfettiEngine,
    drawUniqueStones: drawUniqueStones,
    requestFullscreen: requestFullscreen,
    isFullscreen: isFullscreen,
    safeStorageGet: safeStorageGet,
    safeStorageSet: safeStorageSet,
    registerServiceWorker: registerServiceWorker,
    loadFirebaseSdk: loadFirebaseSdk
  };
})();
