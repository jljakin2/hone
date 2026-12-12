#!/usr/bin/env node
// Refuses secrets, keys, email addresses and paths from a personal machine.
//
//   node scripts/scan-secrets.mjs            every file git knows about, as it is on disk
//   node scripts/scan-secrets.mjs --staged   what is staged, exactly as it would be committed
//
// The rules live in .secretlintrc.json. Git commands run in the current directory.

import { spawnSync } from "node:child_process";
import { lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const secretlint = join(root, "node_modules", ".bin", "secretlint");
const staged = process.argv.includes("--staged");

// An inline comment could switch the scan off for a file, so the comment itself is refused.
// A false positive is fixed in .secretlintrc.json, where the change is in one visible place.
const offSwitch = ["secretlint", "disable"].join("-");

function git(args, input) {
  const result = spawnSync("git", args, { input, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (result.status !== 0) {
    console.error(result.stderr || `git ${args[0]} failed`);
    process.exit(2);
  }
  return result.stdout;
}

function listed(output) {
  return output.split("\0").filter(Boolean);
}

let scanDir = process.cwd();
let files;
let tempDir;

if (staged) {
  const stagedList = git(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]);
  files = listed(stagedList);
  if (files.length > 0) {
    // Scan the staged content, not the working copy, which can differ from it.
    // The real path, so findings can be printed relative to it.
    tempDir = realpathSync(mkdtempSync(join(tmpdir(), "hone-scan-")));
    git(["checkout-index", `--prefix=${tempDir}/`, "-z", "--stdin"], stagedList);
    scanDir = tempDir;
  }
} else {
  files = listed(git(["ls-files", "--cached", "--others", "--exclude-standard", "-z"]));
}

files = files.filter((file) => lstatSync(join(scanDir, file), { throwIfNoEntry: false })?.isFile());

const findings = [];

for (const file of files) {
  const lines = readFileSync(join(scanDir, file), "utf8").split("\n");
  lines.forEach((line, index) => {
    if (line.includes(offSwitch)) {
      findings.push(`${file}:${index + 1}  a comment that switches the scan off`);
    }
  });
}

for (let start = 0; start < files.length; start += 100) {
  const result = spawnSync(
    secretlint,
    [
      "--no-glob",
      "--no-gitignore",
      "--format",
      "json",
      "--secretlintrc",
      join(root, ".secretlintrc.json"),
      ...files.slice(start, start + 100),
    ],
    { cwd: scanDir, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  );

  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    console.error(result.stderr || result.stdout || "The secret scan did not run.");
    process.exit(2);
  }

  for (const { filePath, messages } of report) {
    for (const message of messages) {
      const file = relative(scanDir, filePath);
      findings.push(`${file}:${message.loc.start.line}  ${message.message}`);
    }
  }
}

if (tempDir) rmSync(tempDir, { recursive: true, force: true });

if (findings.length > 0) {
  console.error(`Secret scan refused ${findings.length} finding(s):\n`);
  for (const finding of findings) console.error(`  ${finding}`);
  console.error("\nRemove it, or if it is a false positive, change .secretlintrc.json. See docs/checks.md.");
  process.exit(1);
}

console.log(`Secret scan passed: ${files.length} file(s).`);
