import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { noteLabel } from "@/lib/notes/label";
import { type AskChanges, type AskReport, canReachModel, linkModel, linkTask, pickNotes } from "@/lib/notes/link-model";
import { answerWithin, candidatesFrom, neverPicked, startMax } from "@/lib/notes/suggested-links";
import { noteWords } from "@/lib/pieces/queries";

import { exportVault } from "./export";
import { fakePick } from "./lib/dry";
import { type AskedCase, isLabel, type Judged, type Label, score, type Summary, summarize } from "./lib/grade";
import { buildSets, type Case, type CaseSet } from "./lib/sets";
import { linkCandidates, readJson, readVault, type Vault } from "./lib/vault";

const here = dirname(fileURLToPath(import.meta.url));
/** Where everything of the writer's goes: notes, what was picked from them, and labels. Git ignores it. */
const privateDir = join(here, "private");
const sampleDir = join(here, "sample");
const logFile = join(here, "log.md");

// The app's own variables, where a machine keeps them. One already set stays as it is.
const envFile = join(here, "..", ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const usage = `pnpm eval <command>

  run      Ask the finder about every note in a set, print the scores, keep a run file.
             --set <file>         default evals/sample/holdout-dev.json
             --name <words>       what this run tries; names its file and its row in the log
             --dry                a stand-in picker, with no model and no network
             --model <id>         as Vercel AI Gateway names it; default the app's
             --reasoning <level>  none, minimal, low, medium, high, xhigh or max; default the app's, low
             --cut <characters>   how much of each note is sent, 1 to 1200; default the app's, ${startMax}
             --prompt <file>      a text to tell the model in place of the app's (see "prompt")
             --within <seconds>   how long an ask may take; default the app's, ${answerWithin / 1000}
             --first <count>      only the first notes of the set
             --parallel <count>   asks at once; default 1
             --log <file>         where the row goes; default evals/log.md. A dry run writes no row without it
  sets     Build the sets from a vault: hold-out (dev and test) and unlinked notes to judge.
             --vault <file>       default evals/private/vault.json
             --out <folder>       default the vault's folder
             --seed <number>      default 1
             --unlinked <count>   default 60
             --test <share>       default 0.2
  export   Read one workspace from the database in the environment into evals/private/vault.json.
             --workspace <id>
  score    Count the labels in a judged file.
             --labels <file>
  prompt   Print what the app tells the model, to start a variant from.
`;

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

function writePrivate(folder: string, name: string, value: unknown): string {
  const dir = join(privateDir, folder);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  return path;
}

const shown = (path: string) => {
  const fromHere = relative(process.cwd(), path);
  return fromHere.startsWith("..") ? path : fromHere || ".";
};
const share = (count: number, of: number) => (of ? `${count}/${of} (${Math.round((count / of) * 100)}%)` : "none in this set");
const rounded = (value: number | null, places = 1) => (value === null ? "not reported" : value.toFixed(places));
const whole = (flag: string, said: string | undefined, least: number, most: number): number | undefined => {
  if (said === undefined) return undefined;
  const value = Number(said);
  return Number.isInteger(value) && value >= least && value <= most ? value : fail(`--${flag} takes a whole number from ${least} to ${most}.`);
};

const reasoningLevels = ["provider-default", "none", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
type Reasoning = NonNullable<AskChanges["reasoning"]>;
const isReasoning = (value: string): value is Reasoning => reasoningLevels.some((level) => level === value);

function readSet(path: string): { set: CaseSet; vault: Vault } {
  const read = readJson(path);
  if (!read || typeof read !== "object" || !("cases" in read) || !Array.isArray(read.cases) || !("vault" in read) || typeof read.vault !== "string") {
    return fail(`${shown(path)} is not a set: it needs "vault" and "cases". "pnpm eval sets" writes one.`);
  }
  // Written by `sets`; its cases are trusted to be whole.
  const set = read as CaseSet;
  return { set, vault: readVault(resolve(dirname(path), set.vault)) };
}

type Settings = { model: string; reasoning: Reasoning; cut: number; prompt: string; withinSeconds: number; dry: boolean };

function printSummary(summary: Summary) {
  const tokens =
    summary.inputTokens === null
      ? "not reported"
      : `${summary.inputTokens} in${summary.cachedTokens ? ` (${summary.cachedTokens} read from cache)` : ""}, ${summary.outputTokens ?? 0} out`;
  console.log(
    [
      `Notes asked about        ${summary.cases}${summary.failed ? `, ${summary.failed} with no answer (left out of the scores)` : ""}`,
      `Partner in the top three ${share(summary.inTopThree, summary.partners)}`,
      `Partner picked at all    ${share(summary.found, summary.partners)}`,
      `Suggestions per note     ${rounded(summary.perNote)}`,
      `Got nothing, rightly     ${share(summary.gotNothing, summary.shouldGetNothing)}`,
      `Seconds per ask          median ${rounded(summary.medianSeconds)}, worst ${rounded(summary.worstSeconds)}`,
      `Tokens                   ${tokens}`,
      `Cost                     ${summary.cost === null ? "not reported" : `$${summary.cost.toFixed(4)}`}`,
    ].join("\n"),
  );
}

const logHeader = "| Run | When | Set | Notes | Model | Reasoning | Cut | Prompt | Partner in top 3 | Partner picked | Per note | Got nothing | Median s | Worst s | Tokens in / out | Cost | No answer |";

function logRow(name: string, when: string, set: string, settings: Settings, summary: Summary): string {
  const of = (count: number, all: number) => (all ? `${count}/${all}` : "");
  const cells = [
    name,
    when,
    set,
    summary.cases,
    settings.dry ? "none (dry)" : settings.model,
    settings.reasoning,
    settings.cut,
    settings.prompt,
    of(summary.inTopThree, summary.partners),
    of(summary.found, summary.partners),
    summary.perNote?.toFixed(1) ?? "",
    of(summary.gotNothing, summary.shouldGetNothing),
    summary.medianSeconds?.toFixed(1) ?? "",
    summary.worstSeconds?.toFixed(1) ?? "",
    summary.inputTokens === null ? "" : `${summary.inputTokens} / ${summary.outputTokens ?? 0}`,
    summary.cost === null ? "" : `$${summary.cost.toFixed(4)}`,
    summary.failed,
  ];
  return `| ${cells.map((cell) => String(cell).replaceAll("|", "/")).join(" | ")} |`;
}

/** Asks about one note just as the app does, with what the run changes. Keeps the picked notes' ids and nothing a model wrote. */
async function ask(vault: Vault, one: Case, settings: Settings, changes: AskChanges): Promise<AskedCase> {
  const from = candidatesFrom(linkCandidates(vault, one.note, one.hide), one.note, settings.cut);
  if (!from) return fail(`The set asks about a note the vault does not hold: ${one.note}`);
  const never = neverPicked(from);
  const kept = { note: one.note, expect: one.expect };
  // As in the app: with nothing left to pick, nothing is asked.
  if (never.size >= from.notes.length) return { ...kept, picks: [], outcome: "nothing to pick from", ms: 0 };

  const input = { open: from.open, notes: from.notes.map(({ title, words }) => ({ title, words })), never };
  const started = Date.now();
  if (settings.dry) {
    const picks = fakePick(input);
    return { ...kept, picks: picks.map((at) => from.notes[at].id), outcome: "answered", ms: Date.now() - started };
  }
  let told: AskReport | undefined;
  const answer = await pickNotes(input, settings.withinSeconds * 1000, { ...changes, report: (report) => (told = report) });
  return {
    ...kept,
    picks: Array.isArray(answer) ? answer.map((at) => from.notes[at].id) : null,
    outcome: answer === "refused" ? "refused" : (told?.outcome ?? "failed"),
    status: told?.status,
    ms: told?.ms ?? Date.now() - started,
    input: told?.input,
    cacheRead: told?.cacheRead,
    cacheWrite: told?.cacheWrite,
    output: told?.output,
    cost: told?.cost,
  };
}

/** A note as the writer reads it in the app, for the page they judge suggestions on. */
function asRead(vault: Vault, id: string) {
  const note = vault.notes.find((one) => one.id === id);
  if (!note) return fail(`The vault does not hold ${id}.`);
  const body = noteWords(note).trim();
  return { id, title: noteLabel({ title: note.title, body }), body };
}

async function run(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      set: { type: "string" },
      name: { type: "string" },
      dry: { type: "boolean", default: false },
      model: { type: "string" },
      reasoning: { type: "string" },
      cut: { type: "string" },
      prompt: { type: "string" },
      within: { type: "string" },
      first: { type: "string" },
      parallel: { type: "string" },
      log: { type: "string" },
    },
  });
  const reasoning = values.reasoning ?? "low";
  if (!isReasoning(reasoning)) return fail(`--reasoning takes one of: ${reasoningLevels.join(", ")}.`);
  const task = values.prompt === undefined ? linkTask : readFileSync(values.prompt, "utf8").trim();
  if (!task) return fail("--prompt takes a file with words in it.");
  const settings: Settings = {
    model: values.model ?? String(linkModel),
    reasoning,
    cut: whole("cut", values.cut, 1, 1200) ?? startMax,
    prompt: values.prompt === undefined ? "app" : basename(values.prompt, extname(values.prompt)),
    withinSeconds: whole("within", values.within, 1, 600) ?? answerWithin / 1000,
    dry: values.dry,
  };
  if (!settings.dry && !canReachModel(new Headers())) {
    return fail("No model can be reached: set AI_GATEWAY_API_KEY (see .env.example), or pass --dry to run without one.");
  }

  const setFile = resolve(values.set ?? join(sampleDir, "holdout-dev.json"));
  const { set, vault } = readSet(setFile);
  const cases = set.cases.slice(0, whole("first", values.first, 1, 100_000));
  const changes: AskChanges = { model: settings.model, reasoning: settings.reasoning, task };

  const asked: AskedCase[] = [];
  let next = 0;
  let refusedInARow = 0;
  const askNext = async () => {
    const at = next++;
    asked[at] = await ask(vault, cases[at], settings, changes);
    refusedInARow = asked[at].outcome === "refused" ? refusedInARow + 1 : 0;
    if (process.stderr.isTTY) process.stderr.write(`\r${next}/${cases.length}`);
  };
  // The first ask goes alone, so the rest can reuse what a provider read of the list, as in the app.
  if (cases.length) await askNext();
  await Promise.all(
    Array.from({ length: whole("parallel", values.parallel, 1, 16) ?? 1 }, async () => {
      while (next < cases.length && refusedInARow < 3) await askNext();
    }),
  );
  if (process.stderr.isTTY) process.stderr.write("\n");
  // Every ask begun has ended, so what was answered before a stop is kept.
  const stopped = next < cases.length;

  const at = new Date().toISOString();
  const name = (values.name ?? [settings.dry ? "dry" : settings.model, settings.reasoning, `cut${settings.cut}`, settings.prompt].join(" "))
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^-|-$/g, "");
  const summary = summarize(asked);
  const stamp = at.replace(/\D/g, "").slice(0, 14);
  const runFile = writePrivate("runs", `${stamp}-${name}.json`, { name, at, set: set.name, settings, summary, cases: asked });

  console.log(`${name}: ${set.name}, ${settings.dry ? "a dry run with no model" : settings.model}, reasoning ${settings.reasoning}, ${settings.cut} characters a note, prompt ${settings.prompt}\n`);
  printSummary(summary);
  console.log(`\nRun file: ${shown(runFile)}`);

  const toJudge = asked.filter((one) => one.expect === null && one.picks);
  if (toJudge.length) {
    const file = writePrivate("to-label", `${stamp}-${name}.json`, {
      run: name,
      set: set.name,
      cases: toJudge.map((one) => ({
        ...asRead(vault, one.note),
        suggestions: (one.picks ?? []).map((id, place) => ({ ...asRead(vault, id), rank: place + 1, label: null, reason: "", tag: null })),
      })),
    });
    console.log(`To label: ${shown(file)}`);
  }

  const row = logRow(name, at.slice(0, 16).replace("T", " "), set.name, settings, summary);
  if (stopped) {
    const status = asked.at(-1)?.status;
    return fail(
      `Stopped after ${asked.length} of ${cases.length}: three asks in a row were refused before any model ran${status ? `, the last with status ${status}` : ""}. 401 or 403 is the key, 404 the model's id, 429 too many asks at once. Not written to the log.`,
    );
  }
  if (settings.dry && values.log === undefined) return console.log("A dry run is not written to the log.");
  const log = resolve(values.log ?? logFile);
  if (!existsSync(log)) writeFileSync(log, `${logHeader}\n|${" --- |".repeat(logHeader.split("|").length - 2)}\n`);
  appendFileSync(log, `${row}\n`);
  console.log(`Logged in ${shown(log)}`);
}

function sets(args: string[]) {
  const { values } = parseArgs({
    args,
    options: { vault: { type: "string" }, out: { type: "string" }, seed: { type: "string" }, unlinked: { type: "string" }, test: { type: "string" } },
  });
  const vaultFile = resolve(values.vault ?? join(privateDir, "vault.json"));
  if (!existsSync(vaultFile)) return fail(`${shown(vaultFile)} is not there. "pnpm eval export --workspace <id>" writes it.`);
  const out = resolve(values.out ?? dirname(vaultFile));
  const seed = whole("seed", values.seed, 0, 2 ** 32 - 1) ?? 1;
  const testShare = Number(values.test ?? 0.2);
  if (!(testShare >= 0 && testShare < 1)) return fail("--test takes a share from 0 up to 1, such as 0.2.");

  const built = buildSets(readVault(vaultFile), { seed, unlinked: whole("unlinked", values.unlinked, 0, 100_000) ?? 60, testShare });
  mkdirSync(out, { recursive: true });
  const vault = relative(out, vaultFile);
  const said = (cases: Case[]) =>
    `${cases.filter((one) => one.expect?.length).length} with a hidden partner, ${cases.filter((one) => one.expect?.length === 0).length} that should get nothing`;
  for (const [name, cases, what] of [
    ["holdout-dev", built.dev, said(built.dev)],
    ["holdout-test", built.test, `${said(built.test)}. Keep it for the end`],
    ["unlinked", built.unlinked, `${built.unlinked.length} unlinked primitives to judge`],
  ] as const) {
    const file = join(out, `${name}.json`);
    writeFileSync(file, `${JSON.stringify({ name, vault, seed, cases } satisfies CaseSet, null, 2)}\n`);
    console.log(`${shown(file)}: ${what}.`);
  }
}

async function exportCommand(args: string[]) {
  const { values } = parseArgs({ args, options: { workspace: { type: "string" } } });
  if (!values.workspace) return fail("--workspace takes a workspace's id.");
  const vault = await exportVault(values.workspace.toLowerCase());
  const file = writePrivate(".", "vault.json", vault);
  console.log(
    `${shown(file)}: ${vault.notes.length} notes, ${vault.links.length} links, ${vault.dismissals.length} dismissed suggestions, ${vault.leftUnlinked.length} left unlinked.`,
  );
}

function scoreCommand(args: string[]) {
  const { values } = parseArgs({ args, options: { labels: { type: "string" } } });
  if (!values.labels) return fail("--labels takes a judged file.");
  const read = readJson(resolve(values.labels));
  if (!read || typeof read !== "object" || !("cases" in read) || !Array.isArray(read.cases)) return fail(`${values.labels} has no "cases".`);
  const cases = read.cases.map((one: unknown): Judged[] => {
    const suggestions = one && typeof one === "object" && "suggestions" in one && Array.isArray(one.suggestions) ? one.suggestions : fail("A case has no \"suggestions\".");
    return suggestions.map((suggestion: unknown, place: number): Judged => {
      const given: { rank?: unknown; label?: unknown; tag?: unknown } = suggestion && typeof suggestion === "object" ? suggestion : {};
      if (given.label !== null && given.label !== undefined && !isLabel(given.label)) return fail(`A label is "${String(given.label)}": it must be right, loose or wrong.`);
      return {
        rank: typeof given.rank === "number" ? given.rank : place + 1,
        label: isLabel(given.label) ? given.label : null,
        tag: typeof given.tag === "string" ? given.tag : null,
      };
    });
  });

  const counted = score(cases);
  const judged = counted.suggestions - counted.unjudged;
  const line = (counts: Record<Label, number>) => `right ${counts.right}, loose ${counts.loose}, wrong ${counts.wrong}`;
  console.log(
    [
      `Notes                          ${counted.notes}`,
      `Suggestions judged             ${judged} of ${counted.suggestions}`,
      `All suggestions                ${line(counted.all)}`,
      `The first three                ${line(counted.topThree)}`,
      `Notes with a right one in the first three  ${share(counted.notesWithRight, counted.notes)}`,
      `Notes where every one was wrong            ${share(counted.notesAllWrong, counted.notes)}`,
      "",
      counted.tags.length ? "By tag:" : "No tags.",
      ...counted.tags.map(([tag, counts]) => `  ${tag}: ${line(counts)}`),
    ].join("\n"),
  );
}

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === "run") await run(rest);
  else if (command === "sets") sets(rest);
  else if (command === "export") await exportCommand(rest);
  else if (command === "score") scoreCommand(rest);
  else if (command === "prompt") console.log(linkTask);
  else console.log(usage);
} catch (error) {
  // Its message only: an error from a library can carry what it was sent.
  fail(error instanceof Error ? error.message : "It failed.");
}
