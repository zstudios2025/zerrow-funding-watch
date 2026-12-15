// Reads and commits TRACKER.md through the GitHub contents API, with the token from settings.

export const DEFAULTS = { token: "", repo: "zstudios2025/zerrow-funding-watch", branch: "main" };
const PATH = "TRACKER.md";

export async function loadSettings() {
  return chrome.storage.local.get(DEFAULTS);
}

async function api(cfg, path, init = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, body };
}

function explain(status, body) {
  if (status === 401) return "GitHub rejected the token. Create a new one in Settings.";
  if (status === 403 || status === 404) return "The token cannot reach the tracker repository. Check its repository access and Contents permission in Settings.";
  return `GitHub said ${status}: ${body.message || "unknown error"}`;
}

const decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0)));

function encode(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function readTracker(cfg) {
  const r = await api(cfg, `/repos/${cfg.repo}/contents/${PATH}?ref=${encodeURIComponent(cfg.branch)}`);
  if (!r.ok) throw new Error(explain(r.status, r.body));
  return { text: decode(r.body.content), sha: r.body.sha };
}

// Applies `change` to the latest TRACKER.md and commits it. A 409 means the scan (or another
// save) committed in between, so it re-reads and tries again.
export async function updateTracker(cfg, change, message) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { text, sha } = await readTracker(cfg);
    const r = await api(cfg, `/repos/${cfg.repo}/contents/${PATH}`, {
      method: "PUT",
      body: JSON.stringify({ message, content: encode(change(text)), sha, branch: cfg.branch }),
    });
    if (r.ok) return r.body.commit;
    if (r.status !== 409) throw new Error(explain(r.status, r.body));
  }
  throw new Error("The tracker kept changing while saving. Try again in a minute.");
}

// Confirms the token can read the tracker and push to the repository.
export async function checkAccess(cfg) {
  const repo = await api(cfg, `/repos/${cfg.repo}`);
  if (!repo.ok) throw new Error(explain(repo.status, repo.body));
  if (repo.body.permissions && !repo.body.permissions.push) throw new Error("The token can read the repository but not write to it. Give it Contents: Read and write.");
  await readTracker(cfg);
}
