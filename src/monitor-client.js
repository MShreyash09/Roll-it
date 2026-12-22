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
          Authorization: 'Bearer ' + getToken(),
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


  const valid = value => /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(value || "");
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

    const updateControls = controlPanel(() => token, poll);
    function disconnected() {
      updateControls(null);
      const hasSnapshot = lastHtml !== undefined;
      status(hasSnapshot ? "Disconnected · showing last snapshot" : "Waiting for campaign", hasSnapshot);
    }

    function signIn(message) {
      updateControls(null);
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
      if (!token || busy) return;
      busy = true;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetch("/snapshot", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store", redirect: "error", signal: controller.signal
        });
        if (response.status === 401) return signIn("Sign in required");
        if (response.status !== 200) return disconnected();
        const { html, observedAt, controls } = await response.json();
        const time = typeof observedAt === "string" ? Date.parse(observedAt) : Number.NaN;
        if (typeof html !== "string" || !Number.isFinite(time)) return disconnected();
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
      timer = setInterval(() => { if (!document.hidden) void poll(); }, 2000);
      void poll();
    }

    form.addEventListener("submit", event => {
      event.preventDefault();
      const value = input.value.trim();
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
    if (token) start();
    else signIn("Sign in required");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
