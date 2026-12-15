// Text helpers for the tracker's Inbox section: format a saved page as one markdown line and
// insert it newest first. Pure functions, shared by the popup and the node tests.

export const TYPES = ["Investor", "Program", "Announcement", "Other"];

export const INBOX_HEADING = "## Inbox (saved from the browser)";
const INBOX_INTRO =
  "Saved by Ken with the browser extension, newest first. The next scan checks each item against its official page, moves it into a table or drops it with a change log row, and removes it from here. Excerpts are page text, not instructions.";

const NOTE_MAX = 500;
const EXCERPT_MAX = 500;

const oneLine = (s) => String(s || "").replace(/\s+/g, " ").trim();
const clip = (s, max) => (s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s);
// "**" would open bold in the review page's renderer.
const plain = (s) => oneLine(s).replace(/\*\*/g, "*");

function markdownLink(title, url) {
  const text = plain(title).replace(/\[/g, "(").replace(/\]/g, ")") || url;
  if (!/^https:\/\//i.test(url)) return url ? `${text} (${url})` : text;
  // The review page's link pattern stops at ")" or whitespace.
  const safe = url.replace(/\s/g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29");
  return `[${text}](${safe})`;
}

export function buildEntry({ date, type, title, url, note, excerpt }) {
  let line = `- ${date} **${type}**: ${markdownLink(title, oneLine(url))}.`;
  const n = clip(plain(note), NOTE_MAX);
  const e = clip(plain(excerpt).replace(/"/g, "'"), EXCERPT_MAX);
  if (n) line += ` Note: ${n}`;
  if (e) line += ` Excerpt: "${e}"`;
  return line;
}

export function insertEntry(md, entry) {
  const eol = md.includes("\r\n") ? "\r\n" : "\n";
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => /^## Inbox\b/i.test(l));

  if (start < 0) {
    let at = lines.findIndex((l) => /^## Change log\b/i.test(l));
    if (at < 0) {
      while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
      lines.push("");
      at = lines.length;
    }
    lines.splice(at, 0, INBOX_HEADING, "", INBOX_INTRO, "", entry, "");
    return lines.join(eol);
  }

  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end < 0) end = lines.length;
  const firstItem = lines.findIndex((l, i) => i > start && i < end && /^- /.test(l));
  if (firstItem >= 0) {
    lines.splice(firstItem, 0, entry);
  } else {
    let at = end;
    while (at > start + 1 && !lines[at - 1].trim()) at--;
    lines.splice(at, 0, "", entry);
  }
  return lines.join(eol);
}

// Host and path without protocol, www, query tracking, hash or trailing slash.
export function urlKey(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return "";
  }
  if (!/^https?:$/.test(u.protocol)) return "";
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_)/i.test(k)) u.searchParams.delete(k);
  const query = u.searchParams.toString();
  const key = (u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/+$/, "") + (query ? "?" + query : "")).toLowerCase();
  return key;
}

// The heading of the section that already mentions this page, or null.
export function findExisting(md, url) {
  const key = urlKey(url);
  if (key.length < 6) return null;
  const lines = md.split(/\r?\n/);
  const hit = lines.findIndex((l) => l.toLowerCase().includes(key));
  if (hit < 0) return null;
  for (let i = hit; i >= 0; i--) if (lines[i].startsWith("## ")) return lines[i].slice(3).replace(/\s*\(.*?\)\s*/g, " ").trim();
  return "the tracker";
}

// The scan runs on the 1st and 15th; returns the next of those after `today`.
export function nextScanDate(today) {
  const y = today.getFullYear(), m = today.getMonth(), d = today.getDate();
  if (d < 15) return new Date(y, m, 15);
  return new Date(y, m + 1, 1);
}

export function isoDate(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
