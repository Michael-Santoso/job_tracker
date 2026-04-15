const $ = (id) => document.getElementById(id);

const API_URL = "http://localhost:8000";
const APP_URL = "http://localhost:3000";

let authToken = null;

// ── Auto-connect ──────────────────────────────────────────────────────────────

async function readTokenFromWebapp() {
  // Strategy 1: chrome.cookies API
  try {
    const cookies = await chrome.cookies.getAll({ url: "http://localhost:3000" });

    const sbCookies = cookies.filter((c) => c.name.startsWith("sb-"));

    // Single (unchunked) cookie: sb-xxx-auth-token
    const single = sbCookies.find((c) => c.name.endsWith("-auth-token"));
    if (single) {
      try {
        const data = JSON.parse(decodeURIComponent(single.value));
        if (data?.access_token) return data.access_token;
      } catch {}
    }

    // Chunked cookies: sb-xxx-auth-token.0, sb-xxx-auth-token.1, …
    const chunkMap = {};
    for (const c of sbCookies) {
      const m = c.name.match(/^(sb-.+-auth-token)\.(\d+)$/);
      if (m) {
        const [, base, idx] = m;
        if (!chunkMap[base]) chunkMap[base] = {};
        chunkMap[base][parseInt(idx)] = c.value;
      }
    }
    for (const parts of Object.values(chunkMap)) {
      const maxIdx = Math.max(...Object.keys(parts).map(Number));
      const assembled = Array.from({ length: maxIdx + 1 }, (_, i) => parts[i] ?? "").join("");
      try {
        const data = JSON.parse(decodeURIComponent(assembled));
        if (data?.access_token) return data.access_token;
      } catch {}
    }
  } catch {}

  // Strategy 2: inject into the webapp tab → localStorage + document.cookie
  try {
    const tabs = await chrome.tabs.query({ url: "http://localhost:3000/*" });
    if (tabs.length) {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tabs[0].id },
        func: () => {
          // Try every reasonable decode combination and nested key path
          function tryParse(raw) {
            const attempts = [
              // Supabase SSR v0.5+ format: "base64-<b64>"
              () => atob(raw.replace(/^base64-/, "")),
              () => atob(decodeURIComponent(raw).replace(/^base64-/, "")),
              // Plain JSON / URL-encoded JSON
              () => raw,
              () => decodeURIComponent(raw),
              // Raw base64
              () => atob(raw.replace(/-/g, "+").replace(/_/g, "/")),
            ];
            for (const decode of attempts) {
              try {
                const str = decode();
                const obj = JSON.parse(str);
                const token =
                  obj?.access_token ||
                  obj?.session?.access_token ||
                  obj?.currentSession?.access_token;
                if (token) return token;
              } catch {}
            }
            return null;
          }

          // localStorage
          for (const key of Object.keys(localStorage)) {
            if (key.startsWith("sb-")) {
              const t = tryParse(localStorage.getItem(key) || "");
              if (t) return t;
            }
          }

          // document.cookie — collect single and chunked separately
          const singles = [];
          const chunkMap = {};
          for (const raw of document.cookie.split(";")) {
            const eq = raw.indexOf("=");
            if (eq < 0) continue;
            const name = raw.slice(0, eq).trim();
            const value = raw.slice(eq + 1).trim();
            if (!name.startsWith("sb-")) continue;
            // exact match (unchunked)
            if (/^sb-.+-auth-token$/.test(name)) singles.push(value);
            // chunk: sb-xxx-auth-token.0, .1, …
            const m = name.match(/^(sb-.+-auth-token)\.(\d+)$/);
            if (m) {
              const [, base, idx] = m;
              if (!chunkMap[base]) chunkMap[base] = {};
              chunkMap[base][parseInt(idx)] = value;
            }
          }
          // Try chunked cookies FIRST — these are the active session (larger = current OAuth scopes)
          for (const parts of Object.values(chunkMap)) {
            const max = Math.max(...Object.keys(parts).map(Number));
            const assembled = Array.from({ length: max + 1 }, (_, i) => parts[i] ?? "").join("");
            const t = tryParse(assembled);
            if (t) return t;
          }
          // Fall back to single (unchunked) cookies
          for (const value of singles) {
            const t = tryParse(value);
            if (t) return t;
          }

          return null;
        },
      });
      const token = results?.[0]?.result;
      if (token) return token;
    }
  } catch {}


  return null;
}

async function autoConnect() {
  $("conn-dot").className = "conn-dot gray";
  $("conn-text").textContent = "Connecting...";
  $("btn-capture").disabled = true;

  // Try fresh token from an open webapp tab
  const freshToken = await readTokenFromWebapp();
  if (freshToken) {
    authToken = freshToken;
    await chrome.storage.local.set({ authToken: freshToken });
    setConnected();
    return;
  }

  // Fall back to cached token (only if we couldn't refresh from the webapp)
  const stored = await chrome.storage.local.get("authToken");
  if (stored.authToken) {
    authToken = stored.authToken;
    setConnected();
    return;
  }


  setNotConnected();
}

function setConnected() {
  $("conn-dot").className = "conn-dot green";
  $("conn-text").textContent = "Connected";
  $("btn-capture").disabled = false;
  $("not-connected-hint").classList.add("hidden");
}

function setNotConnected() {
  $("conn-dot").className = "conn-dot red";
  $("conn-text").textContent = "Not connected";
  $("btn-capture").disabled = true;
  $("not-connected-hint").classList.remove("hidden");
}

// ── Full-page screenshot ──────────────────────────────────────────────────────

async function captureFullPage(tab) {
  const tabId = tab.id;
  await chrome.debugger.attach({ tabId }, "1.3");
  try {
    // Get full page dimensions via CDP
    const { contentSize, layoutViewport } = await chrome.debugger.sendCommand(
      { tabId }, "Page.getLayoutMetrics", {}
    );
    const width  = Math.ceil(layoutViewport.clientWidth); // viewport width, not full scrollable width
    const height = Math.min(Math.ceil(contentSize.height), 16000); // cap at 16k px

    const { data } = await chrome.debugger.sendCommand(
      { tabId },
      "Page.captureScreenshot",
      {
        format: "png",
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height, scale: 1 },
      }
    );
    return data; // base64 PNG, no data URI prefix
  } finally {
    await chrome.debugger.detach({ tabId }).catch(() => {});
  }
}

// ── Capture ───────────────────────────────────────────────────────────────────

function setProgress(pct, text) {
  $("progress-fill").style.width = `${pct}%`;
  $("progress-text").textContent = text;
}

function showCapturing() {
  $("progress-area").classList.remove("hidden");
  $("result-area").classList.add("hidden");
  $("error-area").classList.add("hidden");
  $("btn-capture").disabled = true;
  $("btn-label").textContent = "Capturing...";
}

function showResult() {
  $("progress-area").classList.add("hidden");
  $("result-area").classList.remove("hidden");
  $("btn-capture").disabled = false;
  $("btn-label").textContent = "Capture Job";
}

function showError(msg) {
  $("progress-area").classList.add("hidden");
  $("error-area").classList.remove("hidden");
  $("error-text").textContent = msg;
  $("btn-capture").disabled = false;
  $("btn-label").textContent = "Capture Job";
}

$("btn-capture").addEventListener("click", async () => {
  showCapturing();
  setProgress(5, "Checking for duplicates...");

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    // Check if this URL is already tracked before doing anything expensive
    const checkRes = await fetch(
      `${API_URL}/api/jobs/check-url?url=${encodeURIComponent(tab.url)}`,
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    if (checkRes.ok) {
      const { exists } = await checkRes.json();
      if (exists) {
        showError("This job is already in your tracker. Screenshot cancelled.");
        return;
      }
    }

    setProgress(10, "Taking screenshot...");

    let base64;
    try {
      base64 = await captureFullPage(tab);
    } catch {
      // Fallback to visible-area only (e.g. chrome:// pages block debugger)
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
      base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
    }

    // Grab job content text. Try targeted selectors first (catches content
    // inside scrollable panels that a full-page screenshot misses), then
    // fall back to full body text. Null out if the result is too short to
    // be useful — the backend will then use the screenshot/vision path.
    let pageText = null;
    try {
      const textResults = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          // For LinkedIn collections/recommended pages, the layout is split:
          // left = sidebar job list, right = selected job detail panel.
          // We MUST read only the detail panel — the sidebar contains other
          // jobs and will confuse the extractor.
          const isLinkedInCollections =
            window.location.hostname.includes("linkedin.com") &&
            new URLSearchParams(window.location.search).get("currentJobId");

          if (isLinkedInCollections) {
            const detailSelectors = [
              ".scaffold-layout__detail",
              ".jobs-search__job-details--detail-view",
              ".jobs-details__main-content",
              ".job-view-layout",
            ];
            for (const sel of detailSelectors) {
              const el = document.querySelector(sel);
              if (el) {
                const text = el.innerText?.trim();
                if (text && text.length > 200) return text;
              }
            }
            // If we still couldn't find the detail panel, return null so the
            // backend falls back to the screenshot/vision path.
            return null;
          }

          // Ordered list of selectors that contain the job posting content
          // on the most common job sites.
          const selectors = [
            // LinkedIn job detail panel (non-collections pages)
            ".job-view-layout",
            ".jobs-search__job-details",
            ".jobs-details",
            // Indeed
            "#jobDescriptionText",
            ".jobsearch-JobComponent",
            // Glassdoor
            "[data-test='jobDetails']",
            ".JobDetails",
            // Generic fallbacks
            "main",
            "article",
          ];

          for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (el) {
              const text = el.innerText?.trim();
              if (text && text.length > 200) return text;
            }
          }

          // Last resort: full body
          return document.body.innerText?.trim() || null;
        },
      });
      const raw = textResults?.[0]?.result || null;
      // Discard if too short — backend falls back to screenshot vision
      pageText = raw && raw.length >= 200 ? raw : null;
    } catch {}

    setProgress(60, "Uploading...");

    const response = await fetch(`${API_URL}/api/agent/process`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        screenshot: base64,
        url: tab.url,
        initial_status: $("chk-applied").checked ? "applied" : "saved",
        page_text: pageText,
      }),
    });

    if (!response.ok) {
      if (response.status === 401) {
        await chrome.storage.local.remove("authToken");
        authToken = null;
        setNotConnected();
        throw new Error("Session expired. Open the app and try again.");
      }
      const body = await response.text().catch(() => "");
      let detail;
      try { detail = JSON.parse(body).detail; } catch { detail = body; }
      throw new Error(detail || `Server error ${response.status}`);
    }

    setProgress(100, "Captured!");
    setTimeout(showResult, 300);
  } catch (err) {
    showError(err.message || "Something went wrong.");
  }
});

$("btn-retry").addEventListener("click", () => {
  $("error-area").classList.add("hidden");
  $("btn-capture").disabled = false;
  $("btn-label").textContent = "Capture Job";
});

$("btn-open-app").addEventListener("click", () => {
  chrome.tabs.create({ url: APP_URL });
});

$("btn-open-webapp").addEventListener("click", () => {
  chrome.tabs.create({ url: APP_URL });
});

// ── Init ──────────────────────────────────────────────────────────────────────
// Clear any previously cached token so we always prefer a fresh read from the webapp
chrome.storage.local.remove("authToken");
autoConnect();
