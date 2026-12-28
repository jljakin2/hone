// @vitest-environment node
import { createGateway } from "ai";
import { MockLanguageModelV4, MockProviderV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Client } from "@/lib/supabase/signed-in";

import { canReachModel, linkModel, picksMax } from "./link-model";
import { findSuggestedLinks } from "./suggested-links";

// The test docs/product.md asks for before the first assistant feature: it
// fails if anything a model wrote could reach the writer, the database or a
// log. The model and the database are stand-ins; everything between is real.

const prose = "You could argue that attention is a kind of love.";
const note = (at: number, more = {}) => ({
  id: `note-${at}`,
  title: `Note ${at}`,
  body: `What note ${at} says.`,
  source: null,
  source_path: null,
  scaffold: null,
  ...more,
});
/** The open note, one already linked to it, and eight the model may pick, numbered 1 to 10 in that order. */
const vault = Array.from({ length: 10 }, (_, at) => ({
  ...note(at),
  created_at: `2026-01-0${at}`,
  kind: "idea",
  passed_over: at < 2,
  seen_at: "2026-12-26T10:00:00.123456+00:00",
}));
const row = (at: number) => ({ ...note(at), cut: false, kind: "idea", in_inbox: false });
const byWords = 9;

/** A database that keeps what it is told to, counts the asks, and finds note 9 by its words. */
function database({ asksLeft = true, tables = true, found = [row(byWords)] } = {}) {
  const calls: [string, unknown][] = [];
  let kept: string[] = [];
  const counted = new Set<string>();
  let last: { words_hash: string; seen_at: string } | null = null;
  const missing = { data: null, error: { code: "PGRST202" } };
  const rpc = (name: string, args: Record<string, unknown>) => {
    calls.push([name, args]);
    if (name === "suggest_links") return Promise.resolve({ data: found, error: null });
    if (!tables) return Promise.resolve(missing);
    if (name === "take_link_ask") {
      const ticket = asksLeft ? `ticket-${calls.length}` : null;
      if (ticket) counted.add(ticket);
      return Promise.resolve({ data: ticket, error: null });
    }
    if (name === "give_back_link_ask") {
      counted.delete(args.p_ticket as string);
      return { abortSignal: () => Promise.resolve({ data: null, error: null }) };
    }
    if (name === "kept_link_picks") return Promise.resolve({ data: vault.flatMap((one, at) => (kept.includes(one.id) ? [row(at)] : [])), error: null });
    if (name === "save_link_picks") {
      kept = args.p_picks as string[];
      last = { words_hash: args.p_hash as string, seen_at: args.p_seen_at as string };
      return Promise.resolve({ data: null, error: null });
    }
    const rows = { data: args.p_since ? vault.slice(0, 1) : vault, error: null };
    const query = { order: () => query, range: () => Promise.resolve(rows) };
    return query;
  };
  const from = () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve(tables ? { data: last, error: null } : missing) }) }) });
  return { client: { rpc, from } as unknown as Client, calls, kept: () => kept, asks: () => counted.size };
}

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};
type Finish = "stop" | "length" | "content-filter";

function modelSays(text: string, finish: Finish = "stop") {
  const model = new MockLanguageModelV4({
    doGenerate: async () => ({ content: [{ type: "text", text }], finishReason: { unified: finish, raw: undefined }, usage, warnings: [] }),
  });
  answerWith(model);
  return model;
}

// A model named by a string is looked up in the default provider, which on Vercel is the Gateway.
function answerWith(model: MockLanguageModelV4) {
  globalThis.AI_SDK_DEFAULT_PROVIDER = new MockProviderV4({ languageModels: { [linkModel as string]: model } });
}

/** The real Gateway provider, with only the network faked. */
function gatewayAnswers(answer: () => Promise<Response>) {
  const fetched = vi.fn(answer);
  globalThis.AI_SDK_DEFAULT_PROVIDER = createGateway({ apiKey: "test", fetch: fetched });
  return fetched;
}
const refusalTypes: Record<number, string> = { 401: "authentication_error", 403: "forbidden", 429: "rate_limit_exceeded" };
const refusal = (status: number) => () =>
  Promise.resolve(Response.json({ error: { message: "No.", type: refusalTypes[status] ?? "internal_server_error" } }, { status }));
const lost = (code: string) => () => Promise.reject(new TypeError("fetch failed", { cause: Object.assign(new Error(code), { code }) }));

const search = (client: Client, more = {}) => findSuggestedLinks(client, "note-0", { ask: "now", reachable: true, ...more });
const ids = (found: Awaited<ReturnType<typeof search>>) => found?.notes.map((one) => one.id);

let logged: string[];
beforeEach(() => {
  logged = [];
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => void logged.push(args.map(String).join(" ")));
  }
});
afterEach(() => {
  globalThis.AI_SDK_DEFAULT_PROVIDER = undefined;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("what a model picks", () => {
  it("is shown as the writer's own notes, kept, and not asked for again", async () => {
    const model = modelSays('{"notes":[5,3]}');
    const { client, kept, asks } = database();
    const found = await search(client);
    expect(asks()).toBe(1);
    expect(kept()).toEqual(["note-4", "note-2"]);
    expect(ids(found)?.sort()).toEqual(["note-2", "note-4"]);
    expect(found?.notes.find((one) => one.id === "note-4")).toMatchObject({ title: "Note 4", words: "What note 4 says." });

    expect(await search(client)).toEqual(found);
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it("can be nothing, and then nothing is offered", async () => {
    modelSays('{"notes":[]}');
    expect(await search(database().client)).toEqual({ notes: [], picked: true });
  });

  it("holds no note it was not sent, twice, already linked, or the open note, and at most six", async () => {
    modelSays('{"notes":[1,2,0,-3,99,3,3,4,5,6,7,8,9,10]}');
    const { client, kept } = database();
    await search(client);
    expect(kept()).toEqual(["note-2", "note-3", "note-4", "note-5", "note-6", "note-7"]);
    expect(kept()).toHaveLength(picksMax);
  });
});

describe("anything a model writes", () => {
  it.each<[string, string, Finish?]>([
    ["prose", prose],
    ["prose around the numbers", `${prose} {"notes":[3]}`],
    ["prose among the numbers", JSON.stringify({ notes: [3, prose] })],
    ["prose beside the numbers", JSON.stringify({ notes: [3], why: prose })],
    ["prose in place of the numbers", JSON.stringify({ notes: prose })],
    ["half an answer", '{"notes":[3,'],
    ["numbers cut off", '{"notes":[3]}', "length"],
    ["a refusal", prose, "content-filter"],
    ["numbers with a refusal", '{"notes":[3]}', "content-filter"],
    ["nothing", ""],
  ])("is thrown away whole: %s", async (_, text, finish) => {
    modelSays(text, finish);
    const { client, calls, kept, asks } = database();
    const found = await search(client);
    expect(asks()).toBe(1);
    expect(ids(found)).toEqual([`note-${byWords}`]);
    expect(found?.picked).toBe(false);
    expect(kept()).toEqual([]);
    expect(calls.map(([name]) => name)).not.toContain("save_link_picks");
    expect(JSON.stringify([found, calls, logged])).not.toContain("attention is a kind of love");
    expect(logged).toHaveLength(1);
  });
});

describe("with no answer", () => {
  it("gives a slow model up and finds them by tags, links and words", async () => {
    const limits: number[] = [];
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      limits.push(ms);
      const limit = new AbortController();
      setTimeout(() => limit.abort(new DOMException("Too slow", "TimeoutError")), 5);
      return limit.signal;
    });
    answerWith(
      new MockLanguageModelV4({
        doGenerate: ({ abortSignal }) => new Promise((_, reject) => abortSignal?.addEventListener("abort", () => reject(abortSignal.reason))),
      }),
    );
    const { client, asks } = database();
    expect(ids(await search(client))).toEqual([`note-${byWords}`]);
    expect(asks()).toBe(1);
    expect(Math.max(...limits)).toBeLessThan(20_000);
  });

  it("does the same when the provider fails, and logs no more than the error's name", async () => {
    answerWith(new MockLanguageModelV4({ doGenerate: () => Promise.reject(new Error(prose)) }));
    expect(ids(await search(database().client))).toEqual([`note-${byWords}`]);
    expect(logged.join()).not.toContain(prose);
  });

  it.each<[string, number, () => Promise<Response>]>([
    ...[401, 402, 403, 429, 500, 503].map((status): [string, number, () => Promise<Response>] => [`refuses it with ${status}`, 0, refusal(status)]),
    ["cannot be connected to", 0, lost("ECONNREFUSED")],
    ["gives up on a provider", 1, refusal(504)],
    ["is cut off after it was sent", 1, lost("ECONNRESET")],
    ["answers with what cannot be read", 1, () => Promise.resolve(new Response(prose))],
  ])("counts the ask only if a model may have run, when the Gateway %s", async (_, count, answer) => {
    const fetched = gatewayAnswers(answer);
    const { client, asks } = database();
    expect(await search(client)).toMatchObject({ notes: [{ id: `note-${byWords}` }], picked: false });
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(asks()).toBe(count);
  });

  it("says so when nothing else is found, and asks the model again on the next press", async () => {
    const fetched = gatewayAnswers(refusal(403));
    const { client, kept, asks } = database({ found: [] });
    for (const times of [1, 2]) {
      expect(await search(client)).toEqual({ notes: [], picked: false, spent: false, failed: true });
      expect(fetched).toHaveBeenCalledTimes(times);
      expect(asks()).toBe(0);
    }

    modelSays('{"notes":[3]}');
    expect(await search(client)).toMatchObject({ notes: [{ id: "note-2" }], picked: true });
    expect(kept()).toEqual(["note-2"]);
    expect(asks()).toBe(1);
  });

  it("says when that is because the day's asks are spent", async () => {
    modelSays('{"notes":[3]}');
    expect(await search(database({ asksLeft: false, found: [] }).client)).toEqual({ notes: [], picked: false, spent: true, failed: false });
  });

  it("does not call finding nothing a failure, with no model to ask or when the model picks none", async () => {
    expect(await search(database({ found: [] }).client, { reachable: false })).toEqual({ notes: [], picked: false, spent: false, failed: false });
    modelSays('{"notes":[]}');
    expect(await search(database({ found: [] }).client)).toEqual({ notes: [], picked: true });
  });

  it.each([
    ["nothing is configured", {}, { reachable: false }],
    ["the day's asks are spent", { asksLeft: false }, {}],
    ["the tables are not there yet", { tables: false }, {}],
  ])("makes no paid call when %s", async (_, state, how) => {
    const model = modelSays('{"notes":[3]}');
    expect(await search(database(state).client, how)).toMatchObject({ notes: [{ id: `note-${byWords}` }] });
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("only reads what is kept when a note is opened", async () => {
    const model = modelSays('{"notes":[3]}');
    const { client, calls } = database();
    expect(await search(client, { ask: "kept" })).toEqual({ notes: [], picked: true });
    expect(calls.map(([name]) => name)).toEqual(["kept_link_picks"]);
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("knows whether the Gateway can be reached", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    expect(canReachModel(new Headers())).toBe(false);
    expect(canReachModel(new Headers({ "x-vercel-oidc-token": "from-vercel" }))).toBe(true);
  });
});
