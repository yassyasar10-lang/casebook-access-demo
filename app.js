const $ = id => document.getElementById(id);
const page = document.body.dataset.page;
const MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model";
let visionPromise;

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  if (attrs) {
    Object.entries(attrs).forEach(([k, v]) => {
      if (v === null || v === undefined || v === false) return;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (v === true) node.setAttribute(k, "");
      else node.setAttribute(k, v);
    });
  }
  if (children) {
    (Array.isArray(children) ? children : [children]).forEach(c => {
      if (c !== null && c !== undefined) {
        node.append(typeof c === "string" ? document.createTextNode(c) : c);
      }
    });
  }
  return node;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && page !== "login") location.href = "index.html";
    throw new Error(data.error || "Request failed (" + response.status + ").");
  }
  return data;
}

function message(id, text, kind = "") {
  const n = $(id);
  if (n) { n.textContent = text; n.className = "message " + kind; }
}

function toast(text, kind = "success") {
  const r = $("toastRegion");
  if (!r) return;
  const e = el("div", { class: "toast " + kind, text });
  r.append(e);
  setTimeout(() => e.remove(), 4000);
}

function initials(name) {
  return String(name || "?").trim().split(/\s+/).slice(0, 2).map(x => x[0] || "").join("").toUpperCase();
}

function formatTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function statusPill(status) {
  const val = String(status || "Wanted");
  const styles = {
    "Wanted": "border-color:#7f1d1d;background:#2a1417;color:#fca5a5",
    "Under Investigation": "border-color:#5a4727;background:#2a261a;color:#edc279",
    "Arrested": "border-color:#285544;background:#142a29;color:#70dbad",
    "Closed": "border-color:#334155;background:#16202e;color:#94a3b8"
  };
  return el("span", { class: "status-pill", style: styles[val] || styles["Wanted"], text: val });
}

async function ensureModels() {
  if (typeof faceapi === "undefined") {
    throw new Error("face-api.js failed to load. Check network access to jsDelivr.");
  }
  if (!visionPromise) {
    visionPromise = Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
    ]).catch(err => {
      visionPromise = null;
      throw err;
    });
  }
  return visionPromise;
}

const nav = [
  ["dashboard.html", "Overview", "dashboard"],
  ["identify.html", "1:N Live Scan", "verify"],
  ["records.html", "Criminal Database", "users"],
  ["upload.html", "Add Criminal Record", "register"],
  ["history.html", "Scan History", "history"],
  ["settings.html", "System Info", "settings"]
];

function brandLink(href) {
  return el("a", { class: "brand", href }, [
    el("span", { class: "brand-mark", text: "C" }),
    el("span", {}, ["CASEBOOK", el("small", { text: "1:N FACIAL RECOGNITION" })])
  ]);
}

async function refreshNavCount() {
  try {
    const dash = await api("/api/dashboard");
    const badge = $("navUserCount");
    if (badge) badge.textContent = String(dash.users ?? 0);
  } catch (_) {}
}

function shell(contentNode, active, title, eyebrow = "CRIMINAL IDENTIFICATION SYSTEM") {
  document.title = title + " · Casebook";
  const navLinks = nav.slice(0, 5).map(([href, label, key]) => {
    const kids = [label];
    if (key === "users") kids.push(el("b", { id: "navUserCount", text: "—" }));
    return el("a", { class: active === key ? "active" : "", href }, kids);
  });

  const sidebar = el("aside", { class: "sidebar", id: "sidebar" }, [
    brandLink("dashboard.html"),
    el("p", { class: "nav-label", text: "OPERATIONS" }),
    el("nav", { class: "side-nav" }, navLinks),
    el("p", { class: "nav-label nav-label-spaced", text: "SYSTEM" }),
    el("nav", { class: "side-nav" }, [
      el("a", { class: active === "settings" ? "active" : "", href: "settings.html", text: "System Info" })
    ]),
    el("div", { class: "sidebar-bottom" }, [
      el("div", { class: "sidebar-status" }, [el("i", { class: "status-dot" }), el("span", { text: "1:N Engine Active" })]),
      el("button", { id: "logoutBtn", class: "sidebar-logout", type: "button", text: "Sign out" })
    ])
  ]);

  const topbar = el("header", { class: "topbar" }, [
    el("div", { class: "top-left" }, [
      el("button", { class: "mobile-menu", id: "mobileMenu", "aria-label": "Open navigation", text: "☰" }),
      el("div", {}, [el("div", { class: "crumb", text: eyebrow }), el("div", { class: "page-title", text: title })])
    ]),
    el("div", { class: "top-actions" }, [
      el("div", { class: "connection" }, [el("i", { class: "status-dot" }), el("span", { text: "Local 1:N Database" })]),
      el("div", { class: "profile-button" }, [
        el("span", { class: "avatar", text: "A" }),
        el("span", {}, [el("strong", { text: "Operator" }), el("small", { text: "Admin" })])
      ])
    ])
  ]);

  const mainArea = el("main", { class: "main-area" }, [
    contentNode,
    el("footer", { class: "page-footer", text: "Casebook · Real-Time 1:N Criminal Identification System" })
  ]);

  const appShell = el("div", { class: "app-shell" }, [
    el("div", { id: "mobileBackdrop", class: "mobile-backdrop" }),
    sidebar,
    el("div", { class: "app-content" }, [topbar, mainArea])
  ]);

  $("app").replaceChildren(appShell, el("div", { class: "toast-region", id: "toastRegion", "aria-live": "polite" }));
  $("logoutBtn").onclick = async () => { try { await api("/api/logout", { method: "POST", body: "{}" }); } finally { location.href = "index.html"; } };
  $("mobileMenu").onclick = () => $("sidebar").classList.toggle("open");
  $("mobileBackdrop").onclick = () => $("sidebar").classList.remove("open");
  refreshNavCount();
}

function loginPage() {
  document.title = "Sign in · Casebook";
  const form = el("form", { id: "loginForm", class: "login-form" }, [
    el("div", { class: "form-field" }, [
      el("label", { for: "username", text: "Account ID" }),
      el("input", { class: "field-input", id: "username", autocomplete: "username", required: true })
    ]),
    el("div", { class: "form-field" }, [
      el("label", { for: "password", text: "Password" }),
      el("input", { class: "field-input", id: "password", type: "password", autocomplete: "current-password", required: true })
    ]),
    el("p", { id: "loginMessage", class: "message", "aria-live": "polite" }),
    el("button", { class: "btn btn-primary login-submit", text: "Sign in securely" })
  ]);

  const visual = el("section", { class: "login-visual" }, [
    brandLink("#"),
    el("div", { class: "login-visual-copy" }, [
      el("p", { class: "eyebrow", text: "REAL-TIME BIOMETRIC IDENTIFICATION" }),
      el("h1", { text: "1:N Facial Recognition & Criminal Record Lookup." }),
      el("p", { text: "Enroll subject face templates into the local database and scan live camera feeds to identify matching records in real time." })
    ]),
    el("div", { class: "login-visual-foot", text: "LOCAL DATABASE · WINDOWS DPAPI ENCRYPTED TEMPLATES" })
  ]);

  const panelWrap = el("section", { class: "login-panel-wrap" }, [
    el("div", { class: "login-panel" }, [
      brandLink("#"),
      el("p", { class: "eyebrow", text: "RESTRICTED WORKSPACE" }),
      el("h2", { text: "Sign in to continue" }),
      el("p", { text: "Use the local operator credentials printed at server startup." }),
      form
    ])
  ]);

  $("app").replaceChildren(el("main", { class: "login-shell" }, [visual, panelWrap]));
  form.onsubmit = async e => {
    e.preventDefault();
    try {
      await api("/api/login", { method: "POST", body: JSON.stringify({ username: $("username").value.trim(), password: $("password").value }) });
      location.href = "dashboard.html";
    } catch (err) { message("loginMessage", err.message, "error"); }
  };
  api("/api/session").then(() => location.replace("dashboard.html")).catch(() => {});
}

function cameraNodes(p) {
  const capLabel = p === "verify" ? "Scan Snapshot" : "Capture Face";
  return [
    el("div", { class: "camera-stage access-camera-stage" }, [
      el("video", { id: p + "Video", class: "hidden", autoplay: true, playsinline: true, muted: true }),
      el("canvas", { id: p + "Overlay", class: "hidden" }),
      el("div", { id: p + "Placeholder", class: "camera-placeholder" }, [
        el("strong", { text: "Camera preview is paused" }),
        el("small", { text: "Click Start camera to begin facial scanning." })
      ])
    ]),
    el("div", { class: "camera-controls" }, [
      el("label", { class: "camera-select-label" }, [
        "Camera",
        el("select", { class: "field-select", id: p + "Device" }, [el("option", { value: "", text: "Default camera" })])
      ]),
      el("button", { class: "btn btn-primary", id: p + "Start", type: "button", text: "Start camera" }),
      el("button", { class: "btn", id: p + "Capture", type: "button", disabled: true, text: capLabel }),
      el("button", { class: "btn btn-subtle", id: p + "Stop", type: "button", disabled: true, text: "Stop" })
    ]),
    el("div", { class: "scan-feedback" }, [
      el("span", { class: "status-dot" }),
      el("span", { id: p + "Quality", text: "Loading face model…" }),
      el("span", { class: "quality-chip", id: p + "Light", text: "LIGHT —" })
    ]),
    el("div", { class: "form-actions" }, [
      el("img", { id: p + "Preview", class: "image-preview hidden", alt: "Captured preview" }),
      el("button", { class: "btn hidden", id: p + "Retake", type: "button", text: "Clear / Resume Live" }),
      el("span", { id: p + "ModelState", class: "form-help", text: "Model loading…" })
    ])
  ];
}

function drawOverlayBoxes(overlay, sourceEl, items) {
  const stage = overlay.parentElement;
  const stageW = stage.clientWidth || 640;
  const stageH = stage.clientHeight || 480;
  overlay.width = stageW;
  overlay.height = stageH;
  const ctx = overlay.getContext("2d");
  ctx.clearRect(0, 0, stageW, stageH);

  const srcW = sourceEl.videoWidth || sourceEl.naturalWidth || stageW;
  const srcH = sourceEl.videoHeight || sourceEl.naturalHeight || stageH;
  if (!srcW || !srcH || !items || !items.length) return;

  const scale = Math.min(stageW / srcW, stageH / srcH);
  const offsetX = (stageW - srcW * scale) / 2;
  const offsetY = (stageH - srcH * scale) / 2;

  items.forEach(({ box, color, label }) => {
    const x = offsetX + box.x * scale;
    const y = offsetY + box.y * scale;
    const w = box.width * scale;
    const h = box.height * scale;

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, w, h);

    if (label) {
      ctx.font = "600 12px Inter, system-ui, sans-serif";
      const padX = 8;
      const textW = ctx.measureText(label).width;
      const boxW = textW + padX * 2;
      const boxH = 22;
      const labelY = y >= boxH + 4 ? y - boxH - 2 : y + 4;
      const labelX = Math.max(4, Math.min(x, stageW - boxW - 4));

      ctx.fillStyle = color;
      ctx.fillRect(labelX, labelY, boxW, boxH);
      ctx.fillStyle = color === "#34d399" ? "#052016" : "#ffffff";
      ctx.textBaseline = "middle";
      ctx.fillText(label, labelX + padX, labelY + boxH / 2);
    }
  });
}

function clearOverlay(overlay) {
  if (!overlay) return;
  const ctx = overlay.getContext("2d");
  ctx.clearRect(0, 0, overlay.width, overlay.height);
}

function estimateBrightness(video, lightEl) {
  if (!video || !video.videoWidth || !lightEl) return;
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 24;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, 32, 24);
  const data = ctx.getImageData(0, 0, 32, 24).data;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  const avg = sum / (32 * 24);
  lightEl.textContent = avg < 55 ? "LIGHT LOW" : avg > 210 ? "LIGHT BRIGHT" : "LIGHT GOOD";
}

function captureVideoFrame(video, boxes = []) {
  const c = document.createElement("canvas");
  c.width = video.videoWidth || 640;
  c.height = video.videoHeight || 480;
  const ctx = c.getContext("2d");
  ctx.drawImage(video, 0, 0, c.width, c.height);
  boxes.forEach(({ box, color, label }) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.strokeRect(box.x, box.y, box.width, box.height);
    if (label) {
      ctx.font = "600 14px Inter, system-ui, sans-serif";
      const textW = ctx.measureText(label).width;
      const labelY = box.y >= 28 ? box.y - 26 : box.y + 4;
      ctx.fillStyle = color;
      ctx.fillRect(box.x, labelY, textW + 14, 24);
      ctx.fillStyle = color === "#34d399" ? "#052016" : "#ffffff";
      ctx.textBaseline = "middle";
      ctx.fillText(label, box.x + 7, labelY + 12);
    }
  });
  return c.toDataURL("image/jpeg", 0.9);
}

function cameraFlow(p, options = {}) {
  const video = $(p + "Video");
  const overlay = $(p + "Overlay");
  const placeholder = $(p + "Placeholder");
  const select = $(p + "Device");
  const start = $(p + "Start");
  const capture = $(p + "Capture");
  const stop = $(p + "Stop");
  const preview = $(p + "Preview");
  const retake = $(p + "Retake");
  const quality = $(p + "Quality");
  const light = $(p + "Light");
  const modelState = $(p + "ModelState");

  let stream = null;
  let active = false;

  async function listCameras() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter(d => d.kind === "videoinput");
      const current = select.value;
      select.replaceChildren(
        el("option", { value: "", text: "Default camera" }),
        ...cams.map((c, idx) => el("option", { value: c.deviceId, text: c.label || `Camera ${idx + 1}` }))
      );
      if (current) select.value = current;
    } catch (_) {}
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("Camera access requires a modern browser over localhost or HTTPS.", "error");
      return;
    }
    stopCamera(true);
    try {
      quality.textContent = "Starting camera and loading face models…";
      const constraints = {
        video: select.value ? { deviceId: { exact: select.value } } : { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      };
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      video.srcObject = stream;
      await video.play();
      active = true;
      video.classList.remove("hidden");
      overlay.classList.remove("hidden");
      placeholder.classList.add("hidden");
      preview.classList.add("hidden");
      retake.classList.add("hidden");
      capture.disabled = false;
      stop.disabled = false;
      start.textContent = "Restart";
      await listCameras();
      await ensureModels();
      quality.textContent = "Camera active — ready to scan";
      options.onStart?.();
    } catch (err) {
      stopCamera();
      quality.textContent = err.message || "Unable to access camera.";
      toast(err.message || "Camera access failed.", "error");
    }
  }

  function stopCamera(silent = false) {
    active = false;
    options.onStop?.();
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
    video.srcObject = null;
    video.classList.add("hidden");
    overlay.classList.add("hidden");
    clearOverlay(overlay);
    placeholder.classList.remove("hidden");
    capture.disabled = true;
    stop.disabled = true;
    start.textContent = "Start camera";
    if (!silent) {
      quality.textContent = "Camera stopped";
      light.textContent = "LIGHT —";
    }
  }

  start.onclick = startCamera;
  stop.onclick = () => stopCamera(false);
  select.onchange = () => { if (active) startCamera(); };
  retake.onclick = () => {
    preview.classList.add("hidden");
    retake.classList.add("hidden");
    if (active) {
      video.classList.remove("hidden");
      overlay.classList.remove("hidden");
    }
    options.onRetake?.();
  };

  capture.onclick = () => options.onCapture?.({ video, overlay, preview, retake, quality, light });

  ensureModels()
    .then(() => {
      modelState.textContent = "face-api.js models ready (128-D)";
      if (!active) quality.textContent = "Face model ready — start camera to scan";
    })
    .catch(err => {
      modelState.textContent = "Model load failed";
      quality.textContent = err.message;
    });

  listCameras();

  return {
    isActive: () => active,
    startCamera,
    stopCamera,
    video,
    overlay,
    preview,
    retake,
    quality,
    light
  };
}

function renderMatchedProfileCard(res, snapshotUrl) {
  const u = res.user;
  return el("div", { class: "card demo-result", style: "border-color:#7f1d1d" }, [
    el("div", { class: "card-head" }, [
      el("div", { style: "display:flex;align-items:center;gap:10px" }, [
        el("span", { class: "simulated-badge", style: "background:#3f161b;border-color:#ef4444;color:#fecaca", text: "1:N MATCH FOUND" }),
        el("h3", { class: "section-title", text: `${u.fullName} (${u.userId})` })
      ]),
      el("span", { class: "id-chip", style: "color:#fecaca;border-color:#7f1d1d;background:#2a1417", text: `${res.confidence}% confidence · d=${res.distance}` })
    ]),
    el("div", { class: "card-body" }, [
      el("div", { class: "comparison-grid" }, [
        el("div", { class: "comparison-image" }, [
          "CAPTURED FRAME",
          snapshotUrl ? el("img", { src: snapshotUrl, alt: "Matched capture" }) : el("div", { class: "image-empty", text: "Live frame" })
        ]),
        el("div", { class: "comparison-image" }, [
          "INDEXED RECORD",
          el("div", { class: "image-empty", style: "font-size:20px;font-weight:700;color:#fca5a5", text: initials(u.fullName) })
        ]),
        el("div", { class: "profile-details" }, [
          el("h4", { text: u.fullName }),
          el("p", {}, [el("b", { text: "Criminal ID" }), u.userId]),
          el("p", {}, [el("b", { text: "Status" }), u.status || "Wanted"]),
          el("p", {}, [el("b", { text: "Crime / Offense" }), u.crime || "—"]),
          el("p", {}, [el("b", { text: "Case Reference" }), u.caseReference || "—"]),
          el("p", {}, [el("b", { text: "Match Confidence" }), `${res.confidence}% (distance ${res.distance})`]),
          el("p", {}, [el("b", { text: "Updated" }), formatTime(u.updatedAt)])
        ])
      ]),
      el("div", { class: "result-actions" }, [
        el("span", { text: `Matched against encrypted 128-D DPAPI template at threshold < 0.55` }),
        el("a", { class: "btn btn-sm", href: "records.html", text: "Open Criminal Database" })
      ])
    ])
  ]);
}

function setupVerify() {
  const resultHost = el("div", { id: "identifyResult" });
  const continuousCheck = el("input", { type: "checkbox", id: "continuousScan", checked: true });
  const indexedCountEl = el("strong", { text: "—" });
  const facesInFrameEl = el("strong", { text: "0" });
  const lastScanStatusEl = el("strong", { text: "Idle" });
  const lastMatchBadgeEl = el("strong", { text: "None" });

  const cameraCard = el("section", { class: "card camera-panel" }, [
    ...cameraNodes("verify"),
    el("div", { class: "camera-controls", style: "margin-top:6px;margin-bottom:0" }, [
      el("label", { class: "auto-capture", for: "continuousScan" }, [
        continuousCheck,
        el("span", { text: "Enable continuous real-time 1:N scanning" })
      ])
    ])
  ]);

  const sideCard = el("aside", { class: "card" }, [
    el("div", { class: "card-head" }, [
      el("h3", { class: "section-title", text: "1:N Identification Telemetry" }),
      el("span", { class: "quality-chip", text: "THRESHOLD 0.55" })
    ]),
    el("div", { class: "card-body" }, [
      el("p", { class: "scenario-note", text: "All detected faces in the live frame are matched simultaneously against every indexed criminal record in access.db. Matches are highlighted in red; unmatched subjects are labeled Unknown Subject in green." }),
      el("div", { class: "health-list" }, [
        el("div", { class: "health-row" }, [
          el("div", { class: "health-copy" }, [el("strong", { text: "Indexed Criminal Faces" }), el("small", { text: "Encrypted 128-D templates active" })]),
          indexedCountEl
        ]),
        el("div", { class: "health-row" }, [
          el("div", { class: "health-copy" }, [el("strong", { text: "Faces in Current Frame" }), el("small", { text: "Multi-face detection active" })]),
          facesInFrameEl
        ]),
        el("div", { class: "health-row" }, [
          el("div", { class: "health-copy" }, [el("strong", { text: "Scanner State" }), el("small", { text: "Continuous ~1.1s interval" })]),
          lastScanStatusEl
        ]),
        el("div", { class: "health-row" }, [
          el("div", { class: "health-copy" }, [el("strong", { text: "Latest Identification" }), el("small", { text: "Logged at most once / 5s on match" })]),
          lastMatchBadgeEl
        ])
      ]),
      el("a", { class: "btn run-scenario", href: "upload.html", text: "+ Add Criminal Record" })
    ])
  ]);

  const pageNode = el("div", {}, [
    el("div", { class: "page-heading" }, [
      el("div", {}, [
        el("p", { class: "eyebrow", text: "LIVE 1:N BIOMETRIC SEARCH" }),
        el("h1", { text: "1:N Live Scan" }),
        el("p", { text: "Start the camera to scan all faces in real time against the entire criminal database, or capture a manual snapshot." })
      ]),
      el("div", { class: "quick-actions" }, [
        el("a", { class: "btn", href: "history.html", text: "View Scan History" })
      ])
    ]),
    el("div", { class: "camera-layout" }, [
      el("div", {}, [cameraCard, resultHost]),
      sideCard
    ])
  ]);

  shell(pageNode, "verify", "1:N Live Scan");

  api("/api/dashboard").then(d => {
    indexedCountEl.textContent = String(d.enrolled ?? 0);
  }).catch(() => {});

  let scanTimer = null;
  let scanning = false;
  let pausedForSnapshot = false;
  let lastMatchLogAt = 0;

  function scheduleNext() {
    clearTimeout(scanTimer);
    if (!cam.isActive() || !continuousCheck.checked || pausedForSnapshot) return;
    scanTimer = setTimeout(() => runIdentify(false), 1100);
  }

  async function runIdentify(isManual) {
    if (scanning || !cam.isActive()) return;
    const video = cam.video;
    if (video.readyState < 2 || !video.videoWidth) {
      scheduleNext();
      return;
    }

    scanning = true;
    lastScanStatusEl.textContent = isManual ? "Scanning snapshot…" : "Scanning live…";
    try {
      await ensureModels();
      estimateBrightness(video, cam.light);

      const detections = await faceapi
        .detectAllFaces(video)
        .withFaceLandmarks()
        .withFaceDescriptors();

      facesInFrameEl.textContent = String(detections.length);

      if (!detections.length) {
        clearOverlay(cam.overlay);
        cam.quality.textContent = "Camera active — no face detected in frame";
        lastScanStatusEl.textContent = "No face in frame";
        if (isManual) {
          toast("No face detected in snapshot.", "error");
          resultHost.replaceChildren(el("div", { class: "card demo-result" }, [
            el("div", { class: "card-body" }, [
              el("p", { class: "message error", text: "No face detected in the captured frame. Ensure subject is visible and well-lit." })
            ])
          ]));
        }
        return;
      }

      const boxes = [];
      let bestMatch = null;
      let bestMatchDist = Infinity;
      let closestMiss = null;

      for (const det of detections) {
        const descriptor = Array.from(det.descriptor);
        let res = await api("/api/identify", {
          method: "POST",
          body: JSON.stringify({ template: descriptor, silent: !isManual })
        });

        if (!isManual && res.matched && Date.now() - lastMatchLogAt >= 5000) {
          lastMatchLogAt = Date.now();
          api("/api/identify", {
            method: "POST",
            body: JSON.stringify({ template: descriptor, silent: false })
          }).catch(() => {});
        }

        if (res.matched && res.user) {
          const crimeLabel = res.user.crime ? ` · ${res.user.crime}` : "";
          boxes.push({
            box: det.detection.box,
            color: "#ef4444",
            label: `${res.user.fullName} (${res.confidence}%)${crimeLabel}`
          });
          if ((res.distance ?? Infinity) < bestMatchDist) {
            bestMatchDist = res.distance ?? Infinity;
            bestMatch = res;
          }
        } else {
          boxes.push({
            box: det.detection.box,
            color: "#34d399",
            label: "Unknown Subject"
          });
          if (!closestMiss || (res.distance ?? Infinity) < (closestMiss.distance ?? Infinity)) {
            closestMiss = res;
          }
        }
      }

      drawOverlayBoxes(cam.overlay, video, boxes);

      if (bestMatch) {
        const snapUrl = captureVideoFrame(video, boxes);
        cam.quality.textContent = `MATCH FOUND: ${bestMatch.user.fullName} (${bestMatch.confidence}%)`;
        lastScanStatusEl.textContent = "Match detected";
        lastMatchBadgeEl.textContent = `${bestMatch.user.userId} (${bestMatch.confidence}%)`;
        resultHost.replaceChildren(renderMatchedProfileCard(bestMatch, snapUrl));
        if (isManual) {
          pausedForSnapshot = true;
          cam.preview.src = snapUrl;
          cam.preview.classList.remove("hidden");
          cam.retake.classList.remove("hidden");
          video.classList.add("hidden");
          cam.overlay.classList.add("hidden");
          toast(bestMatch.message, "error");
        }
      } else {
        cam.quality.textContent = `Scanning — ${detections.length} unknown subject(s)`;
        lastScanStatusEl.textContent = "No match";
        if (isManual) {
          pausedForSnapshot = true;
          const snapUrl = captureVideoFrame(video, boxes);
          cam.preview.src = snapUrl;
          cam.preview.classList.remove("hidden");
          cam.retake.classList.remove("hidden");
          video.classList.add("hidden");
          cam.overlay.classList.add("hidden");
          resultHost.replaceChildren(el("div", { class: "card demo-result" }, [
            el("div", { class: "card-head" }, [
              el("h3", { class: "section-title", text: "No Matching Criminal Record Found" }),
              el("span", { class: "status-pill", text: "UNKNOWN SUBJECT" })
            ]),
            el("div", { class: "card-body" }, [
              el("p", {
                class: "message",
                text: closestMiss && closestMiss.distance !== null
                  ? `No database template met threshold (< 0.55). Closest distance: ${closestMiss.distance}.`
                  : "No matching criminal record found in database."
              })
            ])
          ]));
        }
      }
    } catch (err) {
      cam.quality.textContent = err.message || "Identification failed.";
      lastScanStatusEl.textContent = "Error";
      if (isManual) toast(err.message, "error");
    } finally {
      scanning = false;
      scheduleNext();
    }
  }

  const cam = cameraFlow("verify", {
    onStart: () => {
      pausedForSnapshot = false;
      scheduleNext();
    },
    onStop: () => {
      clearTimeout(scanTimer);
      pausedForSnapshot = false;
      facesInFrameEl.textContent = "0";
      lastScanStatusEl.textContent = "Idle";
    },
    onRetake: () => {
      pausedForSnapshot = false;
      scheduleNext();
    },
    onCapture: () => runIdentify(true)
  });

  continuousCheck.onchange = () => {
    if (continuousCheck.checked && cam.isActive() && !pausedForSnapshot) {
      scheduleNext();
    } else {
      clearTimeout(scanTimer);
    }
  };
}

function setupRegister() {
  let capturedTemplate = null;
  let activeTab = "camera";

  const userIdInput = el("input", { class: "field-input", id: "userId", placeholder: "e.g. CR-2026-001", required: true });
  const fullNameInput = el("input", { class: "field-input", id: "fullName", placeholder: "Full legal name or known alias", required: true });
  const crimeInput = el("input", { class: "field-input", id: "crime", placeholder: "e.g. Armed Robbery, Wire Fraud", required: true });
  const caseRefInput = el("input", { class: "field-input", id: "caseReference", placeholder: "e.g. CASE-2026-8841" });
  const statusSelect = el("select", { class: "field-select", id: "status" }, [
    el("option", { value: "Wanted", text: "Wanted" }),
    el("option", { value: "Arrested", text: "Arrested" }),
    el("option", { value: "Under Investigation", text: "Under Investigation" }),
    el("option", { value: "Closed", text: "Closed" })
  ]);

  const descriptorStatus = el("p", { id: "descriptorStatus", class: "message", text: "Capture or upload a clear frontal face image to extract the 128-D face template." });
  const submitBtn = el("button", { class: "btn btn-primary", type: "submit", id: "saveRecordBtn", text: "Save Criminal Record" });

  const fileInput = el("input", { type: "file", id: "photoFile", accept: "image/*" });
  const uploadPreview = el("img", { id: "uploadPreview", class: "image-preview hidden", alt: "Uploaded face preview" });
  const dropZone = el("label", { class: "drop-zone", id: "dropZone" }, [
    fileInput,
    el("strong", { text: "Drop subject photograph here or click to browse" }),
    el("small", { text: "Supports JPG, PNG, WebP. Must contain exactly one clear face." })
  ]);

  const cameraTabBtn = el("button", { type: "button", class: "tab-button active", text: "Camera capture" });
  const uploadTabBtn = el("button", { type: "button", class: "tab-button", text: "Upload image" });
  const cameraPanel = el("div", { class: "tab-panel", id: "cameraTabPanel" }, cameraNodes("register"));
  const uploadPanel = el("div", { class: "tab-panel hidden", id: "uploadTabPanel" }, [dropZone, uploadPreview]);

  function setTemplate(desc, msgText, kind = "success") {
    capturedTemplate = desc;
    descriptorStatus.textContent = msgText;
    descriptorStatus.className = "message " + kind;
  }

  function switchTab(tab) {
    activeTab = tab;
    cameraTabBtn.classList.toggle("active", tab === "camera");
    uploadTabBtn.classList.toggle("active", tab === "upload");
    cameraPanel.classList.toggle("hidden", tab !== "camera");
    uploadPanel.classList.toggle("hidden", tab !== "upload");
    if (tab !== "camera") cam.stopCamera(true);
  }

  cameraTabBtn.onclick = () => switchTab("camera");
  uploadTabBtn.onclick = () => switchTab("upload");

  const form = el("form", { id: "registerForm", class: "card" }, [
    el("div", { class: "form-section" }, [
      el("h3", { class: "form-section-title", text: "Criminal Record Details" }),
      el("div", { class: "form-grid" }, [
        el("div", { class: "form-field" }, [
          el("label", { for: "userId" }, ["Criminal ID ", el("span", { class: "required-mark", text: "*" })]),
          userIdInput
        ]),
        el("div", { class: "form-field" }, [
          el("label", { for: "fullName" }, ["Full Name ", el("span", { class: "required-mark", text: "*" })]),
          fullNameInput
        ]),
        el("div", { class: "form-field" }, [
          el("label", { for: "crime" }, ["Crime / Offense ", el("span", { class: "required-mark", text: "*" })]),
          crimeInput
        ]),
        el("div", { class: "form-field" }, [
          el("label", { for: "caseReference", text: "Case Reference" }),
          caseRefInput
        ]),
        el("div", { class: "form-field" }, [
          el("label", { for: "status", text: "Status" }),
          statusSelect
        ])
      ])
    ]),
    el("div", { class: "form-section" }, [
      el("h3", { class: "form-section-title", text: "Biometric Face Enrollment (128-D Descriptor)" }),
      el("div", { class: "tabs" }, [cameraTabBtn, uploadTabBtn]),
      cameraPanel,
      uploadPanel,
      descriptorStatus
    ]),
    el("div", { class: "form-actions" }, [
      el("a", { class: "btn btn-subtle", href: "records.html", text: "Cancel" }),
      submitBtn
    ])
  ]);

  const notice = el("aside", { class: "card notice-card" }, [
    el("h3", { text: "Local 1:N Template Indexing" }),
    el("p", { text: "Source photographs and webcam frames stay strictly inside the browser. face-api.js extracts a 128-dimensional biometric descriptor locally." }),
    el("div", { class: "notice-line" }),
    el("p", { text: "The 128-value descriptor is transmitted to the local Python server and encrypted with Windows DPAPI before storage in access.db." })
  ]);

  const pageNode = el("div", {}, [
    el("div", { class: "page-heading" }, [
      el("div", {}, [
        el("p", { class: "eyebrow", text: "BIOMETRIC ENROLLMENT" }),
        el("h1", { text: "Add Criminal Record" }),
        el("p", { text: "Register a criminal profile and index their 128-D facial descriptor via live webcam or photo upload." })
      ])
    ]),
    el("div", { class: "form-layout" }, [form, notice])
  ]);

  shell(pageNode, "register", "Add Criminal Record");

  const cam = cameraFlow("register", {
    onCapture: async ({ video, preview, retake, quality }) => {
      try {
        await ensureModels();
        quality.textContent = "Extracting 128-D descriptor…";
        const detections = await faceapi.detectAllFaces(video).withFaceLandmarks().withFaceDescriptors();
        if (detections.length !== 1) {
          const msg = detections.length === 0
            ? "No face detected. Position exactly one face in front of the camera."
            : `Detected ${detections.length} faces. Ensure only one subject is in frame for enrollment.`;
          setTemplate(null, msg, "error");
          toast(msg, "error");
          return;
        }
        const desc = Array.from(detections[0].descriptor);
        const snap = captureVideoFrame(video, [{ box: detections[0].detection.box, color: "#38bdf8", label: "Face Indexed (128-D)" }]);
        preview.src = snap;
        preview.classList.remove("hidden");
        retake.classList.remove("hidden");
        video.classList.add("hidden");
        cam.overlay.classList.add("hidden");
        quality.textContent = "Face captured — 128-D template ready";
        setTemplate(desc, "Face template extracted from camera capture (128-D descriptor ready).", "success");
      } catch (err) {
        setTemplate(null, err.message, "error");
        toast(err.message, "error");
      }
    },
    onRetake: () => {
      setTemplate(null, "Capture or upload a clear frontal face image to extract the 128-D face template.", "");
    }
  });

  async function processUploadedFile(file) {
    if (!file) return;
    dropZone.classList.add("has-file");
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        await ensureModels();
        setTemplate(null, "Analyzing uploaded photo…", "");
        const detections = await faceapi.detectAllFaces(img).withFaceLandmarks().withFaceDescriptors();
        if (detections.length !== 1) {
          const msg = detections.length === 0
            ? "No face detected in uploaded photo."
            : `Found ${detections.length} faces in photo. Upload an image containing exactly one face.`;
          uploadPreview.src = url;
          uploadPreview.classList.remove("hidden");
          setTemplate(null, msg, "error");
          toast(msg, "error");
          return;
        }
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const b = detections[0].detection.box;
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = Math.max(2, Math.round(c.width / 220));
        ctx.strokeRect(b.x, b.y, b.width, b.height);
        uploadPreview.src = c.toDataURL("image/jpeg", 0.9);
        uploadPreview.classList.remove("hidden");
        setTemplate(Array.from(detections[0].descriptor), "Face template extracted from uploaded image (128-D descriptor ready).", "success");
      } catch (err) {
        setTemplate(null, err.message, "error");
        toast(err.message, "error");
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setTemplate(null, "Could not read image file.", "error");
    };
    img.src = url;
  }

  fileInput.onchange = () => processUploadedFile(fileInput.files?.[0]);
  dropZone.ondragover = e => { e.preventDefault(); dropZone.classList.add("drag-over"); };
  dropZone.ondragleave = () => dropZone.classList.remove("drag-over");
  dropZone.ondrop = e => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
    const f = e.dataTransfer?.files?.[0];
    if (f) processUploadedFile(f);
  };

  form.onsubmit = async e => {
    e.preventDefault();
    if (!capturedTemplate) {
      setTemplate(null, "Please capture or upload a face image before saving.", "error");
      toast("A face template is required to save the record.", "error");
      return;
    }
    submitBtn.disabled = true;
    try {
      const payload = {
        userId: userIdInput.value.trim(),
        fullName: fullNameInput.value.trim(),
        crime: crimeInput.value.trim(),
        caseReference: caseRefInput.value.trim(),
        status: statusSelect.value,
        template: capturedTemplate
      };
      const created = await api("/api/users", { method: "POST", body: JSON.stringify(payload) });
      toast(`Criminal record ${created.userId} saved and indexed.`);
      form.reset();
      capturedTemplate = null;
      cam.preview.classList.add("hidden");
      cam.retake.classList.add("hidden");
      uploadPreview.classList.add("hidden");
      dropZone.classList.remove("has-file");
      if (cam.isActive()) {
        cam.video.classList.remove("hidden");
        cam.overlay.classList.remove("hidden");
      }
      setTemplate(null, "Record saved. Ready to enroll another subject.", "success");
      refreshNavCount();
    } catch (err) {
      toast(err.message, "error");
    } finally {
      submitBtn.disabled = false;
    }
  };
}

function setupUsers() {
  const searchInput = el("input", { id: "userSearch", placeholder: "Search ID, name, crime, case ref…" });
  const tbody = el("tbody");
  const countBadge = el("span", { class: "count-badge", id: "recordsCount", text: "0" });

  const dialog = el("dialog", { class: "edit-dialog", id: "editDialog" });

  const pageNode = el("div", {}, [
    el("div", { class: "page-heading" }, [
      el("div", {}, [
        el("p", { class: "eyebrow", text: "INDEXED SUBJECTS" }),
        el("h1", {}, ["Criminal Database ", countBadge]),
        el("p", { text: "Search, edit, and manage criminal records and encrypted 128-D face templates." })
      ]),
      el("div", { class: "quick-actions" }, [
        el("a", { class: "btn btn-primary", href: "upload.html", text: "+ Add Criminal Record" })
      ])
    ]),
    el("div", { class: "page-toolbar" }, [
      el("div", { class: "toolbar" }, [
        el("div", { class: "search-field" }, [searchInput])
      ])
    ]),
    el("div", { class: "card" }, [
      el("div", { class: "table-wrap" }, [
        el("table", { class: "data-table" }, [
          el("thead", {}, [
            el("tr", {}, [
              el("th", { text: "Subject" }),
              el("th", { text: "Criminal ID" }),
              el("th", { text: "Crime / Offense" }),
              el("th", { text: "Case Reference" }),
              el("th", { text: "Status" }),
              el("th", { text: "Face Template" }),
              el("th", { text: "Actions" })
            ])
          ]),
          tbody
        ])
      ])
    ]),
    dialog
  ]);

  shell(pageNode, "users", "Criminal Database");

  function openEditDialog(user) {
    let replacementTemplate = null;
    const eUserId = el("input", { class: "field-input", value: user.userId, required: true });
    const eFullName = el("input", { class: "field-input", value: user.fullName, required: true });
    const eCrime = el("input", { class: "field-input", value: user.crime || "" });
    const eCaseRef = el("input", { class: "field-input", value: user.caseReference || "" });
    const eStatus = el("select", { class: "field-select" }, [
      "Wanted", "Arrested", "Under Investigation", "Closed"
    ].map(s => el("option", { value: s, text: s, selected: (user.status || "Wanted") === s })));

    const ePhoto = el("input", { type: "file", accept: "image/*", class: "field-input", style: "padding-top:6px" });
    const ePhotoState = el("small", { class: "form-help", text: user.hasTemplate ? "Existing 128-D template stored (optional upload to replace)." : "No template stored — upload photo to index face." });

    ePhoto.onchange = () => {
      const f = ePhoto.files?.[0];
      if (!f) { replacementTemplate = null; return; }
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = async () => {
        try {
          await ensureModels();
          ePhotoState.textContent = "Extracting 128-D face descriptor…";
          const dets = await faceapi.detectAllFaces(img).withFaceLandmarks().withFaceDescriptors();
          if (dets.length !== 1) {
            replacementTemplate = null;
            ePhotoState.textContent = dets.length === 0 ? "No face detected in photo." : `Found ${dets.length} faces; need exactly 1.`;
            return;
          }
          replacementTemplate = Array.from(dets[0].descriptor);
          ePhotoState.textContent = "New 128-D template ready to save.";
        } catch (err) {
          replacementTemplate = null;
          ePhotoState.textContent = err.message;
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      img.src = url;
    };

    const closeBtn = el("button", { type: "button", class: "dialog-close", text: "×" });
    closeBtn.onclick = () => dialog.close();
    const cancelBtn = el("button", { type: "button", class: "btn btn-subtle", text: "Cancel" });
    cancelBtn.onclick = () => dialog.close();

    const editForm = el("form", {}, [
      el("div", { class: "dialog-title" }, [
        el("h3", { text: `Edit Record · ${user.userId}` }),
        closeBtn
      ]),
      el("div", { class: "form-field" }, [el("label", { text: "Criminal ID" }), eUserId]),
      el("div", { class: "form-field" }, [el("label", { text: "Full Name" }), eFullName]),
      el("div", { class: "form-field" }, [el("label", { text: "Crime / Offense" }), eCrime]),
      el("div", { class: "form-field" }, [el("label", { text: "Case Reference" }), eCaseRef]),
      el("div", { class: "form-field" }, [el("label", { text: "Status" }), eStatus]),
      el("div", { class: "form-field" }, [el("label", { text: "Replace Face Photo (Optional)" }), ePhoto, ePhotoState]),
      el("div", { class: "dialog-actions" }, [cancelBtn, el("button", { type: "submit", class: "btn btn-primary", text: "Save Changes" })])
    ]);

    editForm.onsubmit = async ev => {
      ev.preventDefault();
      try {
        const body = {
          userId: eUserId.value.trim(),
          fullName: eFullName.value.trim(),
          crime: eCrime.value.trim(),
          caseReference: eCaseRef.value.trim(),
          status: eStatus.value
        };
        if (replacementTemplate) body.template = replacementTemplate;
        await api(`/api/users/${user.id}`, { method: "PUT", body: JSON.stringify(body) });
        toast("Criminal record updated.");
        dialog.close();
        loadUsers();
      } catch (err) {
        toast(err.message, "error");
      }
    };

    dialog.replaceChildren(editForm);
    dialog.showModal();
  }

  async function loadUsers() {
    try {
      const q = searchInput.value.trim();
      const rows = await api("/api/users" + (q ? "?q=" + encodeURIComponent(q) : ""));
      countBadge.textContent = String(rows.length);
      refreshNavCount();
      if (!rows.length) {
        tbody.replaceChildren(el("tr", {}, [
          el("td", { colspan: "7" }, [
            el("div", { class: "empty-state" }, [
              el("strong", { text: "No criminal records found" }),
              el("p", { text: q ? "Try adjusting your search query." : "Add a criminal record to begin 1:N identification." })
            ])
          ])
        ]));
        return;
      }

      tbody.replaceChildren(...rows.map(u => {
        const editBtn = el("button", { type: "button", class: "btn btn-sm", "data-edit": u.id, text: "Edit" });
        const delBtn = el("button", { type: "button", class: "btn btn-sm btn-danger", "data-delete": u.id, text: "Delete" });
        editBtn.onclick = () => openEditDialog(u);
        delBtn.onclick = async () => {
          if (!confirm(`Delete criminal record ${u.fullName} (${u.userId})?`)) return;
          try {
            await api(`/api/users/${u.id}`, { method: "DELETE" });
            toast(`Deleted record ${u.userId}.`);
            loadUsers();
          } catch (err) {
            toast(err.message, "error");
          }
        };
        return el("tr", {}, [
          el("td", {}, [
            el("div", { class: "table-person" }, [
              el("span", { class: "avatar", text: initials(u.fullName) }),
              el("div", {}, [el("strong", { text: u.fullName }), el("small", { text: formatTime(u.updatedAt) })])
            ])
          ]),
          el("td", {}, [el("span", { class: "id-chip", text: u.userId })]),
          el("td", { class: "case-copy", text: u.crime || "—" }),
          el("td", { text: u.caseReference || "—" }),
          el("td", {}, [statusPill(u.status)]),
          el("td", {}, [
            el("span", { class: "status-pill" + (u.hasTemplate ? "" : " archived"), text: u.hasTemplate ? "128-D Indexed" : "Missing" })
          ]),
          el("td", {}, [el("div", { class: "row-actions" }, [editBtn, delBtn])])
        ]);
      }));
    } catch (err) {
      toast(err.message, "error");
    }
  }

  let timer;
  searchInput.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(loadUsers, 180);
  };
  loadUsers();
}

function setupDashboard() {
  const stats = [
    ["Total Records", "Registered criminal profiles", el("div", { class: "stat-value", text: "—" })],
    ["Indexed Faces", "Encrypted 128-D templates", el("div", { class: "stat-value", text: "—" })],
    ["Positive Matches", "1:N identifications logged", el("div", { class: "stat-value", text: "—" })],
    ["Unmatched Scans", "Unknown subject scans", el("div", { class: "stat-value", text: "—" })]
  ];

  const statsGrid = el("div", { class: "stats-grid" }, stats.map(([label, note, valEl]) =>
    el("div", { class: "stat-card" }, [
      el("div", { class: "stat-top" }, [el("span", { text: label })]),
      valEl,
      el("div", { class: "stat-note", text: note })
    ])
  ));

  const recordsBody = el("tbody");
  const healthList = el("div", { class: "health-list" });
  const recentScansEl = el("div", { class: "recent-scan-list" });

  const pageNode = el("div", {}, [
    el("div", { class: "page-heading" }, [
      el("div", {}, [
        el("p", { class: "eyebrow", text: "COMMAND OVERVIEW" }),
        el("h1", { text: "Overview" }),
        el("p", { text: "Real-time 1:N criminal identification summary, indexed facial templates, and recent records." })
      ]),
      el("div", { class: "quick-actions" }, [
        el("a", { class: "btn btn-primary", href: "identify.html", text: "Launch 1:N Live Scan" }),
        el("a", { class: "btn", href: "upload.html", text: "+ Add Criminal Record" })
      ])
    ]),
    statsGrid,
    el("div", { class: "dashboard-grid" }, [
      el("section", { class: "card" }, [
        el("div", { class: "card-head" }, [
          el("h3", { class: "section-title", text: "Recent Criminal Records" }),
          el("a", { class: "link-button", href: "records.html", text: "View all →" })
        ]),
        el("div", { class: "table-wrap" }, [
          el("table", { class: "data-table" }, [
            el("thead", {}, [
              el("tr", {}, [
                el("th", { text: "Subject" }),
                el("th", { text: "Criminal ID" }),
                el("th", { text: "Crime / Offense" }),
                el("th", { text: "Case Ref" }),
                el("th", { text: "Status" })
              ])
            ]),
            recordsBody
          ])
        ])
      ]),
      el("aside", { class: "card" }, [
        el("div", { class: "card-head" }, [
          el("h3", { class: "section-title", text: "System Health" })
        ]),
        el("div", { class: "card-body" }, [healthList])
      ])
    ]),
    el("section", { class: "card recent-scans" }, [
      el("div", { class: "card-head" }, [
        el("h3", { class: "section-title", text: "Recent 1:N Scan Activity" }),
        el("a", { class: "link-button", href: "history.html", text: "Full scan history →" })
      ]),
      el("div", { class: "card-body" }, [recentScansEl])
    ])
  ]);

  shell(pageNode, "dashboard", "Overview");

  Promise.all([api("/api/dashboard"), api("/api/health")]).then(([dash, health]) => {
    stats[0][2].textContent = String(dash.users ?? 0);
    stats[1][2].textContent = String(dash.enrolled ?? 0);
    stats[2][2].textContent = String(dash.verified ?? 0);
    stats[3][2].textContent = String(dash.failed ?? 0);

    const recs = dash.recentRecords || [];
    if (!recs.length) {
      recordsBody.replaceChildren(el("tr", {}, [
        el("td", { colspan: "5" }, [
          el("div", { class: "empty-state" }, [
            el("strong", { text: "No criminal records enrolled yet" }),
            el("p", { text: "Add a criminal record to index faces for 1:N matching." })
          ])
        ])
      ]));
    } else {
      recordsBody.replaceChildren(...recs.map(u => el("tr", {}, [
        el("td", {}, [el("strong", { text: u.fullName })]),
        el("td", {}, [el("span", { class: "id-chip", text: u.userId })]),
        el("td", { text: u.crime || "—" }),
        el("td", { text: u.caseReference || "—" }),
        el("td", {}, [statusPill(u.status)])
      ])));
    }

    healthList.replaceChildren(
      el("div", { class: "health-row" }, [
        el("div", { class: "health-copy" }, [el("strong", { text: "SQLite Database" }), el("small", { text: "access.db" })]),
        el("span", { class: "health-value", text: health.database || "connected" })
      ]),
      el("div", { class: "health-row" }, [
        el("div", { class: "health-copy" }, [el("strong", { text: "Template Encryption" }), el("small", { text: "At-rest descriptor protection" })]),
        el("span", { class: "health-value", text: health.templateProtection || "Windows DPAPI" })
      ]),
      el("div", { class: "health-row" }, [
        el("div", { class: "health-copy" }, [el("strong", { text: "1:N Match Threshold" }), el("small", { text: "Euclidean 128-D distance" })]),
        el("span", { class: "health-value", text: "< 0.55" })
      ])
    );

    const recent = dash.recent || [];
    if (!recent.length) {
      recentScansEl.replaceChildren(el("p", { class: "message", text: "No scans logged yet." }));
    } else {
      recentScansEl.replaceChildren(...recent.map(r => el("div", { class: "recent-scan-row" }, [
        el("span", { class: "status-dot " + (r.outcome === "verified" ? "error-dot" : "alt-dot") }),
        el("div", {}, [
          el("b", { text: r.outcome === "verified" ? `MATCH: ${r.claimed_user_id}` : "Unknown Subject" }),
          el("small", { text: `${r.reason} · ${formatTime(r.created_at)}` })
        ]),
        el("em", { text: r.outcome === "verified" ? "MATCH" : "UNMATCHED" })
      ])));
    }
  }).catch(err => toast(err.message, "error"));
}

function setupHistory() {
  const filterSelect = el("select", { class: "field-select history-filter", id: "historyFilter" }, [
    el("option", { value: "all", text: "All scans" }),
    el("option", { value: "verified", text: "Positive Matches" }),
    el("option", { value: "not-verified", text: "Unmatched Scans" })
  ]);
  const searchInput = el("input", { id: "historySearch", placeholder: "Filter by Criminal ID or reason…" });
  const tbody = el("tbody");
  let allRows = [];

  const pageNode = el("div", {}, [
    el("div", { class: "page-heading" }, [
      el("div", {}, [
        el("p", { class: "eyebrow", text: "AUDIT LOG" }),
        el("h1", { text: "Scan History" }),
        el("p", { text: "Chronological log of 1:N identification matches and unmatched snapshot scans." })
      ])
    ]),
    el("div", { class: "page-toolbar" }, [
      el("div", { class: "toolbar" }, [
        el("div", { class: "search-field" }, [searchInput]),
        filterSelect
      ])
    ]),
    el("div", { class: "card" }, [
      el("div", { class: "table-wrap" }, [
        el("table", { class: "data-table" }, [
          el("thead", {}, [
            el("tr", {}, [
              el("th", { text: "Timestamp" }),
              el("th", { text: "Matched Criminal ID" }),
              el("th", { text: "Outcome" }),
              el("th", { text: "Details / Confidence" })
            ])
          ]),
          tbody
        ])
      ])
    ])
  ]);

  shell(pageNode, "history", "Scan History");

  function render() {
    const f = filterSelect.value;
    const q = searchInput.value.trim().toLowerCase();
    const filtered = allRows.filter(r => {
      if (f !== "all" && r.outcome !== f) return false;
      if (q && !`${r.claimed_user_id} ${r.reason}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (!filtered.length) {
      tbody.replaceChildren(el("tr", {}, [
        el("td", { colspan: "4" }, [
          el("div", { class: "empty-state" }, [
            el("strong", { text: "No scan history entries" }),
            el("p", { text: "Run a 1:N Live Scan or Scan Snapshot to record scan events." })
          ])
        ])
      ]));
      return;
    }
    tbody.replaceChildren(...filtered.map(r => el("tr", {}, [
      el("td", { text: formatTime(r.created_at) }),
      el("td", {}, [el("span", { class: "id-chip", text: r.claimed_user_id })]),
      el("td", {}, [
        el("span", {
          class: "status-pill",
          style: r.outcome === "verified" ? "border-color:#7f1d1d;background:#2a1417;color:#fca5a5" : "border-color:#334155;background:#16202e;color:#94a3b8",
          text: r.outcome === "verified" ? "Match Found" : "Unmatched"
        })
      ]),
      el("td", { text: r.reason })
    ])));
  }

  filterSelect.onchange = render;
  searchInput.oninput = render;

  api("/api/verifications").then(rows => {
    allRows = rows;
    render();
  }).catch(err => toast(err.message, "error"));
}

function setupSettings() {
  const details = el("div", { class: "card-body" });
  const pageNode = el("div", {}, [
    el("div", { class: "page-heading" }, [
      el("div", {}, [
        el("p", { class: "eyebrow", text: "SYSTEM CONFIGURATION" }),
        el("h1", { text: "System Info" }),
        el("p", { text: "Local 1:N facial recognition runtime, DPAPI template protection, and database parameters." })
      ])
    ]),
    el("div", { class: "settings-grid" }, [
      el("section", { class: "card" }, [
        el("div", { class: "card-head" }, [el("h3", { class: "section-title", text: "Runtime Status" })]),
        details
      ]),
      el("aside", { class: "card notice-card" }, [
        el("h3", { text: "Architecture Summary" }),
        el("p", { text: "Casebook runs entirely on localhost using the Python standard-library HTTP server, SQLite (access.db), Windows DPAPI template encryption, and browser-side face-api.js 128-D descriptors." })
      ])
    ])
  ]);
  shell(pageNode, "settings", "System Info");

  Promise.all([api("/api/health"), api("/api/session")]).then(([health, sess]) => {
    details.replaceChildren(
      el("div", { class: "settings-row" }, [
        el("div", {}, [el("strong", { text: "Operator Account" }), el("small", { text: "Active local session" })]),
        el("span", { class: "settings-value", text: sess.user || "admin" })
      ]),
      el("div", { class: "settings-row" }, [
        el("div", {}, [el("strong", { text: "Database Engine" }), el("small", { text: "SQLite local store" })]),
        el("span", { class: "settings-value", text: `access.db (${health.database})` })
      ]),
      el("div", { class: "settings-row" }, [
        el("div", {}, [el("strong", { text: "Biometric Encryption" }), el("small", { text: "128-D descriptor protection" })]),
        el("span", { class: "settings-value", text: health.templateProtection || "Windows DPAPI" })
      ]),
      el("div", { class: "settings-row" }, [
        el("div", {}, [el("strong", { text: "1:N Distance Threshold" }), el("small", { text: "Euclidean distance cutoff" })]),
        el("span", { class: "settings-value", text: "< 0.55" })
      ])
    );
  }).catch(err => toast(err.message, "error"));
}

if (page === "login") loginPage();
else if (page === "dashboard") setupDashboard();
else if (page === "verify") setupVerify();
else if (page === "register") setupRegister();
else if (page === "users") setupUsers();
else if (page === "history") setupHistory();
else if (page === "settings") setupSettings();
