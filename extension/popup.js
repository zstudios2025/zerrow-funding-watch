// Popup: prefill from the current tab, then add one line to the tracker's Inbox section.
import { TYPES, buildEntry, insertEntry, findExisting, nextScanDate, isoDate } from "./tracker-inbox.js";
import { loadSettings, readTracker, updateTracker } from "./github.js";

const $ = (id) => document.getElementById(id);

function setStatus(text, kind = "") {
  $("status").className = `status ${kind}`;
  $("status").textContent = text;
}

// Runs inside the page: the highlighted text, or the page's own summary as a fallback.
function pageDetails() {
  const meta = (sel) => document.querySelector(sel)?.content || "";
  return {
    selection: String(getSelection()),
    description: meta('meta[property="og:description"]') || meta('meta[name="description"]'),
  };
}

async function readPage(tabId) {
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: pageDetails });
    return result;
  } catch {
    // Browser pages (edge://, the store, the PDF viewer) refuse scripts; title and link still work.
    return { selection: "", description: "" };
  }
}

function renderTypes(selected) {
  $("types").innerHTML = TYPES.map((t) =>
    `<label><input type="radio" name="type" value="${t}"${t === selected ? " checked" : ""}><span>${t}</span></label>`
  ).join("");
}

async function showExisting(cfg, url) {
  try {
    const { text } = await readTracker(cfg);
    const where = findExisting(text, url);
    $("existing").hidden = !where;
    if (where) $("existing").textContent = `This page is already in ${where}. Saving adds it to the inbox again.`;
  } catch (e) {
    setStatus(e.message, "err");
  }
}

async function save(cfg) {
  const type = document.querySelector('input[name="type"]:checked').value;
  const entry = buildEntry({
    date: isoDate(new Date()),
    type,
    title: $("title").value,
    url: $("url").value,
    note: $("note").value,
    excerpt: $("excerpt").value,
  });
  const message = `Inbox: ${type}, ${$("title").value.trim().slice(0, 60)}`;

  $("save").disabled = true;
  setStatus("Saving…");
  try {
    const commit = await updateTracker(cfg, (md) => insertEntry(md, entry), message);
    await chrome.storage.local.set({ lastType: type });
    const scan = nextScanDate(new Date()).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
    setStatus(`Saved. The ${scan} scan checks it against the official page.`, "ok");
    if (commit?.html_url) {
      const link = Object.assign(document.createElement("a"), { href: commit.html_url, target: "_blank", textContent: " View commit" });
      $("status").append(link);
    }
  } catch (e) {
    setStatus(e.message, "err");
    $("save").disabled = false;
  }
}

async function init() {
  const cfg = await loadSettings();
  const openSettings = (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); };
  $("open-settings").addEventListener("click", openSettings);
  $("setup-btn").addEventListener("click", openSettings);

  if (!cfg.token) {
    $("setup").hidden = false;
    return;
  }

  const { lastType } = await chrome.storage.local.get({ lastType: "Program" });
  renderTypes(lastType);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  $("title").value = tab?.title || "";
  $("url").value = tab?.url || "";
  const page = tab ? await readPage(tab.id) : { selection: "", description: "" };
  $("excerpt").value = page.selection.trim() || page.description.trim();

  $("form").hidden = false;
  $("note").focus();
  $("form").addEventListener("submit", (e) => { e.preventDefault(); save(cfg); });
  $("form").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.ctrlKey && !$("save").disabled) { e.preventDefault(); save(cfg); }
  });
  showExisting(cfg, $("url").value);
}

init();
