(() => {
  const fragment = location.hash.slice(1);
  if (location.href.includes("#")) {
    history.replaceState(history.state, "", location.href.split("#", 1)[0]);
  }

  const key = "roll-it:token";
  const valid = value => /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(value || "");
  const store = value => {
    try {
      if (value) sessionStorage.setItem(key, value);
      else sessionStorage.removeItem(key);
    } catch { /* Storage is optional. */ }
  };

  let token = fragment;
  if (!fragment) {
    try { token = sessionStorage.getItem(key); } catch { /* No fallback. */ }
  }
  token = valid(token) ? token : "";
  store(token);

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

    function disconnected() {
      const hasSnapshot = lastHtml !== undefined;
      status(hasSnapshot ? "Disconnected · showing last snapshot" : "Waiting for campaign", hasSnapshot);
    }

    function signIn(message) {
      clearInterval(timer);
      token = "";
      store("");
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
        const { html, observedAt } = await response.json();
        const time = typeof observedAt === "string" ? Date.parse(observedAt) : Number.NaN;
        if (typeof html !== "string" || !Number.isFinite(time)) return disconnected();
        render(html);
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
      timer = setInterval(() => { if (!document.hidden) poll(); }, 2000);
      poll();
    }

    form.addEventListener("submit", event => {
      event.preventDefault();
      const value = input.value.trim();
      input.value = "";
      if (token) return;
      if (!valid(value)) return signIn("Enter a valid token");
      token = value;
      store(token);
      start();
    });
    $("refresh").addEventListener("click", event => {
      event.preventDefault();
      poll();
    });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
    if (token) start();
    else signIn("Sign in required");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
