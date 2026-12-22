function devicePanel(onForget) {
  const panel = document.querySelector("#device");

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  const details = element("p", "");
  const guidance = element("p", "");
  const status = element("p", "");
  status.setAttribute("role", "status");

  function button(text) {
    const node = element("button", text);
    node.type = "button";
    return node;
  }

  const enable = button("Enable notifications");
  const disable = button("Disable notifications");
  const forget = button("Forget device");
  panel.replaceChildren(
    element("h2", "Paired device"), details, guidance, enable, disable, forget, status
  );
  panel.hidden = true;

  let device = null;
  let previous = null;
  let busy = false;

  function render() {
    panel.hidden = !device;
    if (!device) return;

    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const needsHomeScreen = ios && !navigator.standalone &&
      !matchMedia("(display-mode: standalone)").matches;
    const supported = isSecureContext && "serviceWorker" in navigator &&
      "PushManager" in window && "Notification" in window;
    const denied = supported && Notification.permission === "denied";

    details.textContent = `${device.role} · ${device.id.slice(0,8)} · Expires ${new Date(device.expires).toLocaleString()}`;
    guidance.textContent = ""
    if (needsHomeScreen) guidance.textContent = "On iOS use Share → Add to Home Screen, then open the installed app."
    else if (!supported) guidance.textContent = "Notifications unavailable in this browser."
    else if (denied) guidance.textContent = "Allow notifications in browser settings to enable alerts."
    else if (!device.publicKey) guidance.textContent = "Set ROLL_IT_PUSH_CONTACT on the host to enable notifications."

    enable.hidden = !supported || needsHomeScreen || Boolean(device.subscribed);
    enable.disabled = busy || denied || !device.publicKey;
    disable.hidden = !device.subscribed;
    disable.disabled = forget.disabled = busy;
  }

  async function post(path, body) {
    const headers = { "X-Roll": "1", "X-Device": device.id };
    const options = { method: "POST", mode: "same-origin", redirect: "error", headers };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(body);
    }
    const response = await fetch(path, options);
    if (!response.ok) throw new Error(`Server returned ${response.status}`);
  }

  async function run(action, failure) {
    if (!device || busy) return;
    const current = device;
    const isCurrent = () => device?.id === current.id;
    busy = true;
    status.textContent = "";
    render();
    try {
      await action(current, isCurrent);
    } catch {
      if (isCurrent()) status.textContent = failure;
    } finally {
      busy = false;
      render();
    }
  }

  enable.onclick = () => run(async (current, isCurrent) => {
    const base64 = current.publicKey.replace(/-/g, "+").replace(/_/g, "/");
    const key = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    // Call before any await that could consume the click's user activation.
    const permission = Notification.permission === "default"
      ? await Notification.requestPermission()
      : Notification.permission;
    if (!isCurrent()) return;
    if (permission !== "granted") {
      status.textContent = permission === "denied"
        ? "Notification permission was denied."
        : "Notification permission was not granted.";
      return;
    }

    await navigator.serviceWorker.register("/sw.js");
    const registration = await navigator.serviceWorker.ready;
    if (!isCurrent()) return;
    const old = await registration.pushManager.getSubscription()
    if (old && old.options.applicationServerKey) {
      const prior = new Uint8Array(old.options.applicationServerKey)
      if (prior.length !== key.length || prior.some((byte, i) => byte !== key[i])) await old.unsubscribe()
    }
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key
    });
    if (!isCurrent()) return;
    await post("/subscribe", subscription.toJSON());
    if (isCurrent()) {
      device.subscribed = true;
      status.textContent = "Notifications enabled.";
    }
  }, "Could not enable notifications. Please try again.");

  disable.onclick = () => run(async (_current, isCurrent) => {
    await post("/unsubscribe");
    if (!isCurrent()) return;
    const registration = await navigator.serviceWorker?.getRegistration("/");
    const subscription = await registration?.pushManager?.getSubscription();
    if (isCurrent() && subscription) await subscription.unsubscribe();
    if (isCurrent()) {
      device.subscribed = false;
      status.textContent = "Notifications disabled.";
    }
  }, "Could not finish disabling notifications. Please try again.");

  forget.onclick = () => run(async (_current, isCurrent) => {
    await post("/forget");
    if (isCurrent()) await onForget();
  }, "Could not finish forgetting this device. Please try again.");

  return function update(snapshot) {
    const next = snapshot && JSON.stringify([
      snapshot.role, snapshot.expires, snapshot.id, snapshot.publicKey, snapshot.subscribed
    ]);
    if (next === previous) return;
    previous = next;
    if (snapshot?.id !== device?.id) status.textContent = "";
    device = snapshot ? { ...snapshot } : null;
    render();
  };
}

function controlPanel(getToken, refresh) {
  const panel = document.getElementById('controls');
  const names = new Map([['pause', 'Pause'], ['resume', 'Resume'], ['stop', 'Stop'], ['retry', 'Retry']]);
  const stateMessages = new Map([
    ['running', 'Running · Commands take effect after the current job.'],
    ['paused', 'Runner is paused.'],
    ['pausing', 'Pause will take effect after the current job.'],
    ['stopping', 'Stop will take effect after the current job.'],
    ['retryable', 'Worker failed · Retry once within five minutes or stop.'],
    ['retrying', 'Retry requested.'],
    ['resuming', 'Resume requested.'],
    ['finalizing', 'Final checks in progress.'],
    ['ended', 'Runner has ended. No actions are available.']
  ]);
  const make = (tag, text = '') => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };
  const stateLine = make('p');
  const notice = make('p');
  stateLine.setAttribute('aria-live', 'polite');
  notice.setAttribute('role', 'status');
  const buttons = make('div');
  const audit = make('details');
  const events = make('ul');
  audit.append(make('summary', 'Recent audit events'), events);
  panel.replaceChildren(make('h2','Campaign controls'), stateLine, buttons, notice, audit);

  let signature, runnerId, connection = 0, busy = false;
  const setDisabled = () => {
    for (const button of buttons.children) button.disabled = busy;
  };

  async function send(action, id, version) {
    if (busy || panel.hidden) return;
    if (action === 'stop' && !window.confirm('Stop after the current job?')) return;
    if (action === 'retry' && !window.confirm('Retry the failed job once?')) return;
    const startedOn = connection;
    const report = text => {
      if (connection === startedOn) notice.textContent = text;
    };
    busy = true;
    setDisabled();
    report('Sending request…');
    try {
      const response = await fetch('/control/' + action, {
        method: 'POST',
        headers: {
          ...getToken(),
          'X-Runner': id,
          'X-Version': String(version)
        },
        redirect: 'error',
        signal: AbortSignal.timeout(6000)
      });
      if (response.status === 204) report(names.get(action) + ' queued.');
      else if (response.status === 409) report('Controls are stale. Refreshing…');
      else report('Request was not accepted.');
    } catch {
      report('Could not confirm the request.');
    } finally {
      try { await refresh(); } catch { report('Could not refresh controls.'); }
      busy = false;
      setDisabled();
    }
  }

  return function update(controls) {
    panel.hidden = !controls;
    if (!controls || controls.runnerId !== runnerId) {
      runnerId = controls?.runnerId;
      signature = undefined;
      notice.textContent = '';
      connection++;
    }
    if (!controls) return;
    const { runnerId: id, version, state, events: recent } = controls;
    const actions = state === 'ended' ? [] : controls.actions.filter(action => names.has(action));
    const next = JSON.stringify([version, state, actions, recent]);
    if (next === signature) return;
    notice.textContent = '';
    signature = next;
    const message = [stateMessages.get(state) || 'Runner controls are available.'];
    stateLine.textContent = message.join(' ');
    buttons.replaceChildren(...actions.map(action => {
      const button = make('button', names.get(action));
      button.type = 'button';
      button.onclick = () => { void send(action, id, version); };
      button.dataset.action = action;
      return button;
    }));
    setDisabled();
    events.replaceChildren(...recent.map(({ at, actor, action }) => make('li', `${new Date(at).toLocaleString('en-GB',{ timeZone:'Asia/Kolkata', hour12:false })} IST · ${actor} · ${action}`)));
  };
}

(() => {
  const fragment = location.hash.slice(1);
  if (location.href.includes("#")) {
    history.replaceState(history.state, "", location.href.split("#", 1)[0]);
  }


  const valid = value => /^(?:[A-Za-z0-9_-]{24}|[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048])$/.test(value || "");
  let token = valid(fragment) ? fragment : "";
  function init() {
    const $ = id => document.getElementById(id);
    const connection = $("connection"), updated = $("updated"), report = $("report");
    const form = $("login"), input = $("token");
    let lastHtml, timer, busy = false;
    input.type = "password";
    input.value = "";

    function status(message, stale = false) {
      connection.textContent = message;
      document.body.classList.toggle("stale", stale);
    }

    let deviceId
    const credentials = () => {
      if (token) return {Authorization: 'Bearer ' + token}
      return deviceId ? {'X-Device':deviceId} : {}
    }
    const updateControls = controlPanel(credentials, poll)
    const updateDevice = devicePanel(() => signIn('Device forgotten'))
    if ('serviceWorker' in navigator && isSecureContext) {
      navigator.serviceWorker.register('/sw.js').catch(() => status('App installation unavailable'))
    }
    $('remember').onclick = async () => {
      if (!token || busy) return
      $('remember').disabled = true
      try {
        const response = await fetch('/pair', {
          method:'POST', headers:{...credentials(), 'X-Roll':'1'}, redirect:'error'
        })
        if (!response.ok) throw Error('Pairing declined')
        token = ''
        $('pair').hidden = true
        await poll()
      } catch {
        $('pair-status').textContent = 'Could not pair. Check your connection and try again.'
      } finally {
        $('remember').disabled = false
      }
    }
    function disconnected() {
      updateControls(null);
      const hasSnapshot = lastHtml !== undefined;
      status(hasSnapshot ? "Disconnected · showing last snapshot" : "Waiting for campaign", hasSnapshot);
    }

    function signIn(message) {
      updateControls(null);
      updateDevice(null)
      $('pair').hidden = true
      deviceId = undefined
      report.replaceChildren()
      lastHtml = undefined
      clearInterval(timer);
      token = "";

      form.hidden = false;
      status(message, lastHtml !== undefined);
    }

    function render(html) {
      if (html === lastHtml) return;
      const details = () => report.querySelectorAll("details[data-key]");
      const summary = el => el.querySelector(":scope > summary");
      const open = new Map();
      let focusedKey;
      for (const el of details()) {
        open.set(el.dataset.key, el.open);
        if (summary(el) === document.activeElement) focusedKey = el.dataset.key;
      }
      const { scrollX, scrollY } = window;
      const { scrollLeft, scrollTop } = report;
      report.innerHTML = html;
      for (const el of details()) {
        const id = el.dataset.key;
        if (open.has(id)) el.open = open.get(id);
        if (id === focusedKey) summary(el)?.focus({ preventScroll: true });
      }
      report.scrollTo({ left: scrollLeft, top: scrollTop, behavior: "instant" });
      window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
      lastHtml = html;
    }

    async function poll() {
      if (busy) return;
      busy = true;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetch("/snapshot", {
          headers: credentials(),
          cache: "no-store", redirect: "error", signal: controller.signal
        });
        if (response.status === 401) return signIn("Sign in required");
        if (response.status !== 200) return disconnected();
        const { html, observedAt, controls, device, pairable } = await response.json();
        const time = typeof observedAt === "string" ? Date.parse(observedAt) : Number.NaN;
        if (typeof html !== "string" || !Number.isFinite(time)) return disconnected();
        deviceId = device?.id
        updateDevice(device)
        $('pair').hidden = !(pairable && token)
        render(html);
        updateControls(controls);
        updated.textContent = new Date(time).toLocaleTimeString();
        status("Monitor connected");
      } catch {
        disconnected();
      } finally {
        clearTimeout(timeout);
        busy = false;
      }
    }

    function start() {
      form.hidden = true;
      disconnected();
      clearInterval(timer)
      timer = setInterval(() => { if (!document.hidden) void poll(); }, 2000);
      void poll();
    }

    form.addEventListener("submit", event => {
      event.preventDefault();
      const value = input.value.trim().split("#").at(-1);
      input.value = "";
      if (token) return;
      if (!valid(value)) return signIn("Enter a valid token");
      token = value;

      start();
    });
    $("refresh").addEventListener("click", event => {
      event.preventDefault();
      void poll();
    });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) void poll(); });
    start();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
