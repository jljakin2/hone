// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const script = join(dirname(fileURLToPath(import.meta.url)), "scan-secrets.mjs");

// Inside a git hook, git points these at the real repository. The throwaway
// repositories below must never touch it.
const env = { ...process.env };
for (const name of Object.keys(env)) {
  if (name.startsWith("GIT_")) delete env[name];
}

// Every sample is joined at run time so this file passes the scan it tests.
const refused: Record<string, string> = {
  "aws-key.txt": ["AKIA", "Q7XJ2LMN4PRS6TUV"].join(""),
  "github-token.txt": ["ghp", "_", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"].join(""),
  "private-key.pem": [
    ["-----BEGIN RSA", "PRIVATE KEY-----"].join(" "),
    "MIIEowIBAAKCAQEAx1yZk0s4n3v5b7c9d1f3h5j7l9n1p3r5t7v9x1z3B5D7F9H1",
    ["-----END RSA", "PRIVATE KEY-----"].join(" "),
  ].join("\n"),
  "supabase-secret.txt": ["sb", "secret", "abcDEF123456ghiJKL7890"].join("_"),
  "jwt.txt": ["eyJhbGciOiJIUzI1NiIsInR5cCI6", "eyJyb2xlIjoic2VydmljZV9yb2xl", "c2lnbmF0dXJlLXBhcnQ"].join("."),
  "email.md": ["Written by jane.doe", "fastmail.com"].join("@"),
  "mac-path.md": ["See /", "Users", "/jane/dev/hone"].join(""),
  "linux-path.md": ["See /", "home", "/jane/dev/hone"].join(""),
  "public-secret.env": ["NEXT", "PUBLIC", "SUPABASE", "SERVICE", "ROLE", "KEY=x"].join("_"),
  "hard-coded.ts": ["const apiKey", ' "k9f2m4q8r1t5w7y0a3c6e8g1";'].join(" ="),
  "off-switch.ts": ["// secretlint", "disable"].join("-"),
};

const allowed: Record<string, string> = {
  "placeholder-email.md": "Write to name@example.com",
  "reserved-domain-email.md": "Try ops@sub.region.example.test and long.name@holdings.example.com",
  "form-placeholder.md": 'placeholder="name@company.com"',
  "git-remote.md": "git@github.com:org/repo.git",
  "package-version.md": "pnpm@9.10.0 and next@16.5.1",
  "ci-path.md": "/home/runner/work",
  "public-env.env": "NEXT_PUBLIC_SUPABASE_URL=\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=",
};

const repos: string[] = [];

function makeRepo(files: Record<string, string>) {
  const repo = mkdtempSync(join(tmpdir(), "hone-scan-test-"));
  repos.push(repo);
  spawnSync("git", ["init", "--quiet"], { cwd: repo, env });
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, name)), { recursive: true });
    writeFileSync(join(repo, name), `${content}\n`);
  }
  return repo;
}

function scan(repo: string, ...args: string[]) {
  const result = spawnSync("node", [script, ...args], { cwd: repo, env, encoding: "utf8" });
  return { status: result.status, output: result.stdout + result.stderr };
}

afterAll(() => {
  for (const repo of repos) rmSync(repo, { recursive: true, force: true });
});

describe("secret scan rules", () => {
  let result: ReturnType<typeof scan>;

  beforeAll(() => {
    result = scan(makeRepo({ ...refused, ...allowed }));
  }, 60_000);

  it("fails when anything is refused", () => {
    expect(result.status).toBe(1);
  });

  it.each(Object.keys(refused))("refuses %s", (name) => {
    expect(result.output).toContain(`${name}:`);
  });

  it.each(Object.keys(allowed))("allows %s", (name) => {
    expect(result.output).not.toContain(`${name}:`);
  });

  it("does not print the secret it found", () => {
    expect(result.output).not.toContain(refused["github-token.txt"]);
  });
});

describe("secret scan of staged files", () => {
  it("passes a clean repository", () => {
    const repo = makeRepo(allowed);
    spawnSync("git", ["add", "--all"], { cwd: repo, env });

    expect(scan(repo, "--staged").status).toBe(0);
  }, 60_000);

  it("refuses a staged secret even after the working copy is cleaned", () => {
    const repo = makeRepo({ "notes.md": refused["github-token.txt"] });
    spawnSync("git", ["add", "--all"], { cwd: repo, env });
    writeFileSync(join(repo, "notes.md"), "clean\n");

    const result = scan(repo, "--staged");

    expect(result.status).toBe(1);
    expect(result.output).toContain("\n  notes.md:1  ");
  }, 60_000);

  it("ignores a secret that is not staged", () => {
    const repo = makeRepo({ "notes.md": "clean" });
    spawnSync("git", ["add", "--all"], { cwd: repo, env });
    writeFileSync(join(repo, "notes.md"), `${refused["github-token.txt"]}\n`);

    expect(scan(repo, "--staged").status).toBe(0);
  }, 60_000);
});
