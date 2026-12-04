const checkInterval = 5 * 60 * 1000;
const recentCheck = 10000;
const activationTimeout = 20000;
const versionPattern = /^[0-9a-f]{16}$/;

export function startAppUpdates({ busyReason }, win = window) {
  const { document, navigator } = win;
  const serviceWorker = navigator.serviceWorker;
  const release = document.querySelector('meta[name="study-release"]').content;
  if (!serviceWorker || !win.isSecureContext || !versionPattern.test(release)) return;

  const notice = document.querySelector('#update-notice');
  const title = document.querySelector('#update-title');
  const detail = document.querySelector('#update-detail');
  const button = document.querySelector('#update-button');
  const workersSeen = new WeakSet();
  const workerVersions = new WeakMap();
  let registration;
  let registering;
  let checkInProgress;
  let lastCheck = -Infinity;
  let pending;
  let apply;
  let reloading = false;

  function display(heading, message, label = '새로고침', disabled = false) {
    notice.hidden = false;
    title.textContent = heading;
    detail.textContent = message;
    button.textContent = label;
    button.disabled = disabled;
  }

  function failed(message) {
    if (apply) win.clearTimeout(apply.timeout);
    apply = undefined;
    display('업데이트를 완료하지 못했어요', message, '다시 시도');
  }

  function versionOf(worker) {
    if (!worker) return Promise.resolve(undefined);
    if (workerVersions.has(worker)) return workerVersions.get(worker);
    const result = new Promise(resolve => {
      const channel = new win.MessageChannel();
      const finish = value => {
        win.clearTimeout(timeout);
        channel.port1.close();
        resolve(versionPattern.test(value) ? value : undefined);
      };
      const timeout = win.setTimeout(finish, 1500);
      channel.port1.onmessage = event => finish(event.data);
      try {
        worker.postMessage({ type: 'STUDY_VERSION' }, [channel.port2]);
      } catch {
        finish();
      }
    });
    workerVersions.set(worker, result);
    result.then(value => { if (!value) workerVersions.delete(worker); });
    return result;
  }

  async function inspect() {
    if (!registration || reloading) return;
    const controller = serviceWorker.controller;
    const waiting = registration.waiting;
    const waitingRelease = await versionOf(waiting);
    if (waiting !== registration.waiting || controller !== serviceWorker.controller) return;
    const controllerRelease = await versionOf(controller);
    if (waiting !== registration.waiting || controller !== serviceWorker.controller || reloading) return;

    if (apply && controllerRelease === apply.release) {
      win.clearTimeout(apply.timeout);
      apply = undefined;
      const reason = busyReason();
      if (!reason) {
        reloading = true;
        win.location.reload();
        return;
      }
      pending = { release: controllerRelease };
      display('새 버전이 준비됐어요', reason);
      return;
    }
    if (apply) return;
    if (waitingRelease && (registration.active || controller)) {
      pending = { release: waitingRelease, worker: waiting };
    } else if (controllerRelease && controllerRelease !== release) {
      pending = { release: controllerRelease };
    } else {
      pending = undefined;
    }
    if (pending) {
      display('새 버전이 준비됐어요', busyReason() || '지금 보고 있는 화면에서 최신 버전을 적용할 수 있어요.');
    } else if (controllerRelease === release) {
      if (button.textContent === '새로고침') notice.hidden = true;
      controller.postMessage({ type: 'STUDY_CLEAN', release });
    }
  }

  function observe(worker) {
    if (!worker || workersSeen.has(worker)) return;
    workersSeen.add(worker);
    const wasUpdate = Boolean(registration.active || serviceWorker.controller);
    function changed() {
      if (worker.state === 'installed') {
        void inspect();
      } else if (worker.state === 'redundant' && wasUpdate && !registration.waiting &&
          (!registration.installing || registration.installing === worker)) {
        failed('새 파일을 받지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
      }
    }
    worker.addEventListener('statechange', changed);
    changed();
  }

  async function getRegistration() {
    if (registration) return registration;
    registering ??= serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).then(result => {
      registration = result;
      result.addEventListener('updatefound', () => observe(result.installing));
      observe(result.installing);
      return result;
    }).finally(() => { registering = undefined; });
    return registering;
  }

  async function check(force = false) {
    if (document.visibilityState !== 'visible' || !navigator.onLine || reloading || apply) return;
    if (checkInProgress) return checkInProgress;
    if (!force && win.Date.now() - lastCheck < recentCheck) return;
    lastCheck = win.Date.now();
    checkInProgress = (async () => {
      try {
        // Register already checks for newer script bytes on the first visit.
        const existing = registration;
        const current = await getRegistration();
        if (existing && !current.waiting && !current.installing) {
          const update = () => current.update();
          if (navigator.locks) {
            await navigator.locks.request('sangon-study-update:' + current.scope, { ifAvailable: true }, lock => lock && update());
          } else {
            await update();
          }
        }
        await inspect();
        if (force && !pending && !current.installing && button.textContent === '확인 중') notice.hidden = true;
      } catch {
        if (force) failed('연결을 확인하고 다시 시도해 주세요.');
      }
    })().finally(() => { checkInProgress = undefined; });
    return checkInProgress;
  }

  serviceWorker.addEventListener('controllerchange', () => void inspect());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void inspect();
      void check();
    }
  });
  win.addEventListener('pageshow', () => {
    void inspect();
    void check();
  });
  win.addEventListener('focus', () => void check());
  win.addEventListener('online', () => void check(true));
  win.setInterval(check, checkInterval);

  button.addEventListener('click', async () => {
    if (apply || reloading) return;
    if (!navigator.onLine && !pending) {
      failed('인터넷에 다시 연결한 뒤 시도해 주세요.');
      return;
    }
    if (!pending) {
      display('새 버전을 확인 중이에요', '다운로드를 다시 확인하고 있어요.', '확인 중', true);
      await check(true);
      if (registration?.installing && !pending) {
        display('새 버전을 받는 중이에요', '다운로드를 마치면 새로고침할 수 있어요.', '받는 중', true);
      }
      return;
    }
    const reason = busyReason();
    if (reason) {
      display('새 버전이 준비됐어요', reason);
      return;
    }
    const target = pending;
    apply = {
      release: target.release,
      timeout: win.setTimeout(() => failed('화면을 유지했어요. 다시 시도해 주세요.'), activationTimeout)
    };
    display('새 버전을 적용 중이에요', '잠시만 기다려 주세요.', '적용 중', true);
    try {
      target.worker?.postMessage({ type: 'STUDY_ACTIVATE', release: target.release });
      await inspect();
    } catch {
      failed('화면을 유지했어요. 다시 시도해 주세요.');
    }
  });

  void check();
}
