import { loadSettings, checkAccess } from "./github.js";

const $ = (id) => document.getElementById(id);
const FIELDS = ["token", "repo", "branch"];

const cfg = await loadSettings();
for (const f of FIELDS) $(f).value = cfg[f];

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const next = Object.fromEntries(FIELDS.map((f) => [f, $(f).value.trim()]));
  $("save").disabled = true;
  $("status").className = "status";
  $("status").textContent = "Testing…";
  try {
    await checkAccess(next);
    await chrome.storage.local.set(next);
    $("status").className = "status ok";
    $("status").textContent = "Connected. The extension can read and update TRACKER.md.";
  } catch (err) {
    $("status").className = "status err";
    $("status").textContent = `${err.message} Settings not saved.`;
  } finally {
    $("save").disabled = false;
  }
});
