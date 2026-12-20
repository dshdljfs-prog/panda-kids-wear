#!/usr/bin/env node
/**
 * build-check — يطابق كود الوركرز اللي على main بالنسخة اللي اتنشرت فعلًا.
 *
 * الفكرة: BUILD_ID في wrangler.toml بيحمل اسم الكوميت اللي كوده هو المنشور.
 * الفحص بيقارن بصمة sha256 لملفات كود كل وركر (كل حاجة تحت مجلد الوركر ما عدا
 * wrangler.toml، لأن السطر BUILD_ID نفسه بيتغير في كوميت البصمة).
 *
 * الاستخدام:
 *   node scripts/check-build.mjs            # فحص محلي: كود BUILD_ID = كود HEAD
 *   node scripts/check-build.mjs --live     # كمان يقارن /health المنشور بـ BUILD_ID
 *
 * كود الخروج: 0 لو مطابق، 1 لو فيه فرق، 2 لو مفيش BUILD_ID أو git مش متاح.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const args = process.argv.slice(2);
const live = args.includes("--live");
const showFiles = args.includes("--files");

function git(argv, opts = {}) {
  return execFileSync("git", argv, { encoding: "buffer", maxBuffer: 128 * 1024 * 1024, ...opts });
}

let root;
try {
  root = git(["rev-parse", "--show-toplevel"]).toString().trim();
} catch (e) {
  console.error("مش قادر أشغّل git — الفحص ده لازم يتشغّل من جوه الريبو.");
  process.exit(2);
}

function readAt(rev, path) {
  try {
    return git(["show", `${rev}:${path}`], { cwd: root }).toString("utf8");
  } catch (e) {
    return null;
  }
}

/* بصمة كود وركر: كل الملفات تحته ما عدا wrangler.toml (سطر BUILD_ID بيتغير في كوميت البصمة) */
function fingerprint(rev, dir) {
  const listed = git(["ls-tree", "-r", "--name-only", rev, "--", dir], { cwd: root }).toString("utf8");
  const files = listed.split("\n").map((s) => s.trim()).filter(Boolean)
    .filter((f) => !/(^|\/)wrangler\.toml$/.test(f))
    .filter((f) => !/(^|\/)README\.md$/i.test(f))
    .filter((f) => !/(^|\/)\.[^/]+$/.test(f))
    .sort();
  const h = createHash("sha256");
  for (const f of files) {
    h.update(f);
    h.update("\0");
    h.update(git(["show", `${rev}:${f}`], { cwd: root }));
    h.update("\0");
  }
  return { hash: h.digest("hex"), files: files.length };
}

/* مجلدات الوركرز = أي مجلد تحت worker/ فيه wrangler.toml */
const dirs = [];
try {
  const tree = git(["ls-tree", "-r", "--name-only", "HEAD", "--", "worker"], { cwd: root }).toString("utf8");
  for (const line of tree.split("\n")) {
    const m = /^(worker\/[^/]+)\/wrangler\.toml$/.exec(line.trim());
    if (m) dirs.push(m[1]);
  }
} catch (e) { /* fall through */ }

if (!dirs.length) {
  console.error("مفيش وركرز فيها wrangler.toml تحت worker/.");
  process.exit(2);
}

let bad = 0;
let missing = 0;
for (const dir of dirs) {
  const toml = readAt("HEAD", `${dir}/wrangler.toml`) || "";
  const name = (/^\s*name\s*=\s*"([^"]+)"/m.exec(toml) || [])[1] || dir;
  const build = (/^\s*BUILD_ID\s*=\s*"([^"]*)"/m.exec(toml) || [])[1] || "";
  if (!build) {
    console.log(`- ${name}: مفيش BUILD_ID (مش داخل الفحص)`);
    missing++;
    continue;
  }
  let base;
  try {
    base = fingerprint(build, dir);
  } catch (e) {
    console.log(`- ${name}: BUILD_ID=${build} مش موجود في الريبو`);
    bad++;
    continue;
  }
  const head = fingerprint("HEAD", dir);
  if (showFiles) {
    const listed = git(["ls-tree", "-r", "--name-only", "HEAD", "--", dir], { cwd: root }).toString("utf8");
    for (const f of listed.split("\n").map((x) => x.trim()).filter(Boolean)) {
      if (/(^|\/)wrangler\.toml$/.test(f) || /(^|\/)README\.md$/i.test(f)) continue;
      const h = createHash("sha256").update(git(["show", `HEAD:${f}`], { cwd: root })).digest("hex");
      console.log(`     ${f} ${h}`);
    }
  }
  const same = base.hash === head.hash;
  console.log(`${same ? "OK  " : "DIFF"} ${name}: BUILD_ID=${build} (${base.files} ملف) · بصمة ${base.hash.slice(0, 16)} · HEAD ${head.hash.slice(0, 16)}`);
  if (!same) {
    bad++;
    console.log(`     فيه كود على main مش منشور — لازم BUILD_ID يتحدّث لكوميت الكود الجديد بعد النشر.`);
  }
}

if (live) {
  const toml = readAt("HEAD", "worker/admin-bot/wrangler.toml") || "";
  const url = (/^\s*WORKER_URL\s*=\s*"([^"]+)"/m.exec(toml) || [])[1] || "";
  const build = (/^\s*BUILD_ID\s*=\s*"([^"]*)"/m.exec(toml) || [])[1] || "";
  if (!url) {
    console.log("- /health: مفيش WORKER_URL في wrangler.toml");
  } else {
    try {
      const r = await fetch(url.replace(/\/$/, "") + "/health", { headers: { "cache-control": "no-store" } });
      const j = await r.json();
      const ok = String(j.build || "") === build;
      console.log(`${ok ? "OK  " : "DIFF"} /health: المنشور build=${j.build || "(فاضي)"} · المتوقع ${build}`);
      if (!ok) bad++;
    } catch (e) {
      console.log(`- /health: مش قادر أوصل (${e.message})`);
      bad++;
    }
  }
}

if (bad) {
  console.error(`\nالفحص فشل: ${bad} مشكلة.`);
  process.exit(1);
}
console.log("\nالفحص تمام: كود main هو نفسه الكود المنشور" + (live ? " و/health مطابق." : "."));
process.exit(0);
