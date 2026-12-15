// Run: node --test extension/tracker-inbox.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildEntry, insertEntry, findExisting, urlKey, nextScanDate, INBOX_HEADING } from "./tracker-inbox.js";

const TRACKER = `# Zerrow funding watch

## Act now (Ken)

- [ ] Something

## Government programs

| Program | Fit | Official page |
| --- | --- | --- |
| SR&ED | Strong | https://www.canada.ca/en/revenue-agency/sred.html |

## Change log

| Date | Program | Change |
| --- | --- | --- |
`;

const entry = (n) => `- 2026-12-15 **Other**: item ${n}.`;

test("buildEntry makes one safe markdown line", () => {
  const line = buildEntry({
    date: "2026-12-15",
    type: "Investor",
    title: "Fund [II] **launch**",
    url: "https://example.com/a (b)",
    note: "met at\nevent",
    excerpt: 'Says "hello"',
  });
  assert.equal(line, `- 2026-12-15 **Investor**: [Fund (II) *launch*](https://example.com/a%20%28b%29). Note: met at event Excerpt: "Says 'hello'"`);
  assert.ok(!line.includes("\n"));
});

test("buildEntry leaves out empty note and excerpt, and does not link http", () => {
  assert.equal(buildEntry({ date: "2026-12-15", type: "Program", title: "X", url: "http://x.ca", note: " ", excerpt: "" }), "- 2026-12-15 **Program**: X (http://x.ca).");
});

test("buildEntry clips long excerpts", () => {
  const line = buildEntry({ date: "d", type: "Other", title: "t", url: "https://a.ca", note: "", excerpt: "x".repeat(900) });
  assert.ok(line.length < 600);
  assert.ok(line.endsWith('…"'));
});

test("insertEntry creates the inbox before the change log", () => {
  const out = insertEntry(TRACKER, entry(1));
  const lines = out.split("\n");
  const inbox = lines.indexOf(INBOX_HEADING);
  assert.ok(inbox > lines.indexOf("## Government programs"));
  assert.ok(inbox < lines.indexOf("## Change log"));
  assert.equal(lines[inbox + 4], entry(1));
  assert.equal(lines[inbox + 5], "");
});

test("insertEntry puts the newest item first", () => {
  const out = insertEntry(insertEntry(TRACKER, entry(1)), entry(2));
  assert.ok(out.indexOf(entry(2)) < out.indexOf(entry(1)));
  assert.equal(out.split(INBOX_HEADING).length, 2);
});

test("insertEntry fills an emptied inbox and keeps the blank line before the next section", () => {
  const empty = TRACKER.replace("## Change log", `${INBOX_HEADING}\n\nIntro.\n\n## Change log`);
  const out = insertEntry(empty, entry(1));
  assert.ok(out.includes(`Intro.\n\n${entry(1)}\n\n## Change log`));
});

test("insertEntry appends at the end when there is no change log", () => {
  const out = insertEntry("# T\n\n## A\n\ntext\n", entry(1));
  assert.ok(out.endsWith(`${entry(1)}\n`));
  assert.ok(out.includes("text\n\n## Inbox"));
});

test("insertEntry keeps Windows line endings", () => {
  const out = insertEntry(TRACKER.replace(/\n/g, "\r\n"), entry(1));
  assert.ok(!/[^\r]\n/.test(out));
});

test("urlKey ignores protocol, www, tracking and trailing slash", () => {
  assert.equal(urlKey("https://www.Example.com/Path/?utm_source=x&id=2#top"), "example.com/path?id=2");
  assert.equal(urlKey("edge://settings"), "");
});

test("findExisting names the section that already has the page", () => {
  assert.equal(findExisting(TRACKER, "http://canada.ca/en/revenue-agency/sred.html/?utm_medium=email"), "Government programs");
  assert.equal(findExisting(TRACKER, "https://example.com/new"), null);
});

test("nextScanDate is the next 1st or 15th", () => {
  assert.equal(nextScanDate(new Date(2026, 11, 3)).toDateString(), new Date(2026, 11, 15).toDateString());
  assert.equal(nextScanDate(new Date(2026, 11, 15)).toDateString(), new Date(2027, 0, 1).toDateString());
});
