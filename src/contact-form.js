const form = document.getElementById("contact-form");
const status = document.getElementById("form-status");
const submit = form.querySelector("button[type=submit]");
const host = document.getElementById("contact-turnstile");
const retry = document.getElementById("retry-verification");
const verification = document.getElementById("verification-status");
const client = document.getElementById("f-client");
client.value = "js";
form.noValidate = true;

let sending = false;
let tried = false;
let ready = false;
let attempt = 0;
let widget;
let script;

function updateSubmit() {
  submit.disabled = sending || !ready;
}

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve();
  script?.remove();
  return new Promise((resolve, reject) => {
    script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

async function verify() {
  const id = ++attempt;
  ready = false;
  updateSubmit();
  retry.hidden = true;
  verification.textContent = "認証を準備しています…";
  const controller = new AbortController();
  function failed() {
    if (attempt !== id) return true;
    ++attempt;
    clearTimeout(timer);
    controller.abort();
    ready = false;
    updateSubmit();
    verification.textContent = "認証を完了できませんでした。入力内容を残したまま、認証をやり直せます。";
    retry.hidden = false;
    return true;
  }
  const timer = setTimeout(failed, 30000);
  try {
    if (widget !== undefined) window.turnstile.remove(widget);
    widget = undefined;
    const [response] = await Promise.all([
      fetch("/api/contact-config", { signal: controller.signal }), loadTurnstile(),
    ]);
    const config = await response.json();
    if (id !== attempt) return;
    if (!response.ok || !config.siteKey) return failed();
    widget = window.turnstile.render(host, {
      sitekey: config.siteKey, action: "contact", language: "ja", theme: "light", retry: "never",
      callback() {
        if (id !== attempt) return;
        clearTimeout(timer);
        verification.textContent = "";
        ready = true;
        updateSubmit();
      },
      "before-interactive-callback"() {
        clearTimeout(timer);
        verification.textContent = "認証を完了してください。";
      },
      "error-callback": failed, "expired-callback": failed, "timeout-callback": failed,
    });
  } catch {
    failed();
  }
}

function showErrors(errors) {
  let first;
  for (const name of Object.keys(LIMITS)) {
    const field = form.elements.namedItem(name);
    const message = errors[name];
    document.getElementById(field.id + "-err").textContent = message || "";
    if (message) {
      field.setAttribute("aria-invalid", "true");
      first ??= field;
    } else {
      field.removeAttribute("aria-invalid");
    }
  }
  return first;
}

function setStatus(kind, text) {
  status.className = "status " + kind;
  status.textContent = text;
}

function validate() {
  return showErrors(validateContact(Object.fromEntries(new FormData(form))).errors);
}

form.addEventListener("input", () => {
  if (tried) validate();
});
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (sending || !ready) return;
  tried = true;
  const invalid = validate();
  if (invalid) {
    setStatus("error", "入力内容を確認してください。");
    invalid.focus();
    return;
  }
  sending = true;
  updateSubmit();
  setStatus("sending", "送信しています…");
  try {
    const response = await fetch("/api/contact", {
      method: "POST", headers: { Accept: "application/json" }, body: new FormData(form),
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true) {
      setStatus("error", result.message || "送信できませんでした。もう一度お試しください。");
      (showErrors(result.errors || {}) || status).focus();
    } else {
      form.reset();
      client.value = "js";
      tried = false;
      setStatus("done", "お問い合わせを受け付けました。ありがとうございました。");
      status.focus();
    }
  } catch {
    setStatus("error", "送信結果を確認できませんでした。通信状況を確認してください。");
    status.focus();
  } finally {
    sending = false;
    verify();
  }
});
retry.addEventListener("click", verify);
verify();
