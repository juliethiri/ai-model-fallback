import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import {
  CHAINS,
  PROVIDERS,
  getChain,
  getProvider,
  modelsForProvider,
  openCodeModelsFor,
  providersForChain,
} from "../dist/index.js";

const registry = JSON.parse(readFileSync(new URL("../dist/registry.json", import.meta.url), "utf8"));

test("registry defines every provider and chain used by consumers", () => {
  assert.deepEqual(Object.keys(PROVIDERS), ["azure-openai", "groq", "gemini", "openrouter", "deepseek"]);
  assert.deepEqual(Object.keys(CHAINS), [
    "general-chat",
    "smart-match",
    "firm-narrative",
    "firm-report",
    "firm-assistant",
    "research-worker",
  ]);
  assert.equal(registry.schemaVersion, 1);
});

test("chains are non-empty, complete and unique", () => {
  for (const [chainId, chain] of Object.entries(CHAINS)) {
    assert.ok(chain.models.length > 0, `${chainId} must not be empty`);
    const seen = new Set();
    for (const entry of chain.models) {
      assert.ok(entry.provider in PROVIDERS, `${entry.provider} must be defined`);
      assert.ok(entry.model.trim().length > 0);
      const key = `${entry.provider}:${entry.model}`;
      assert.ok(!seen.has(key), `${chainId} repeats ${key}`);
      seen.add(key);
    }
  }
});

test("providers expose env names, endpoints and privacy notes without credentials", () => {
  assert.deepEqual(PROVIDERS.gemini.keyEnv, [
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "GOOGLE_GENERATIVE_AI_API_KEY",
  ]);
  assert.equal(PROVIDERS.groq.chatUrl, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(PROVIDERS.openrouter.modelsUrl, "https://openrouter.ai/api/v1/models");
  assert.equal(PROVIDERS["azure-openai"].endpointEnv, "AZURE_OPENAI_ENDPOINT");
  assert.equal(PROVIDERS["azure-openai"].chatAuth, "api-key");
  assert.equal(PROVIDERS.gemini.chatAuth, "bearer");
  assert.equal(PROVIDERS.gemini.generateAuth, "x-goog-api-key");
  assert.equal(PROVIDERS.deepseek.chatUrl, "https://api.deepseek.com/chat/completions");
  for (const provider of Object.values(PROVIDERS)) {
    assert.match(provider.dataNote, /data|terms|retention|policy/i);
  }
  const serialized = JSON.stringify(registry);
  assert.doesNotMatch(serialized, /(?:sk-|AIza|Bearer [A-Za-z0-9_-]{12,})/);
});

test("chain order and refreshed model IDs match the agreed routes", () => {
  assert.deepEqual(providersForChain("general-chat"), ["groq", "gemini", "openrouter", "deepseek"]);
  assert.deepEqual(modelsForProvider("general-chat", "groq"), [
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
    "qwen/qwen3.8-27b",
  ]);
  assert.equal(modelsForProvider("general-chat", "gemini").length, 7);

  assert.deepEqual(providersForChain("smart-match"), ["groq", "gemini", "openrouter", "deepseek"]);
  assert.deepEqual(getChain("smart-match").map((entry) => entry.model), [
    "openai/gpt-oss-20b",
    "gemini-2.5-flash",
    "openrouter/free",
    "deepseek-flash",
  ]);

  assert.deepEqual(providersForChain("firm-narrative"), [
    "azure-openai",
    "groq",
    "openrouter",
    "deepseek",
    "gemini",
  ]);
  assert.deepEqual(modelsForProvider("firm-narrative", "deepseek"), ["deepseek-flash"]);
  assert.deepEqual(modelsForProvider("firm-narrative", "openrouter"), ["anthropic/claude-sonnet-4.6"]);

  assert.deepEqual(providersForChain("firm-report"), ["groq", "openrouter", "deepseek", "gemini"]);
  assert.deepEqual(modelsForProvider("firm-assistant", "gemini"), ["gemini-2.5-flash"]);
  assert.deepEqual(providersForChain("firm-assistant"), [
    "azure-openai",
    "groq",
    "gemini",
    "deepseek",
    "openrouter",
  ]);
});

test("retired model IDs are absent from every chain", () => {
  const models = Object.values(CHAINS).flatMap((chain) => chain.models.map((entry) => entry.model));
  for (const retired of [
    "deepseek-chat",
    "google/gemini-2.5-pro",
    "anthropic/claude-3.5-sonnet",
    "llama-3.3-70b-versatile",
  ]) {
    assert.ok(!models.includes(retired), `${retired} must not remain`);
  }
});

test("research worker chain exposes ordered OpenCode model IDs", () => {
  assert.deepEqual(openCodeModelsFor("research-worker"), [
    "google/gemini-3.5-flash-lite",
    "openrouter/openrouter/free",
  ]);
  for (const entry of getChain("research-worker")) {
    const provider = getProvider(entry.provider);
    assert.ok(entry.openCodeModel?.startsWith(`${provider.openCodeProvider}/`));
    assert.ok(entry.openCodeModel?.endsWith(`/${entry.model}`));
  }
});

test("exported registry data is immutable and unknown IDs fail clearly", () => {
  assert.ok(Object.isFrozen(PROVIDERS));
  assert.ok(Object.isFrozen(CHAINS));
  assert.ok(Object.isFrozen(getChain("smart-match")));
  assert.throws(() => getChain("smart-match").push({ provider: "groq", model: "x" }), TypeError);
  assert.throws(() => getChain("missing"), /Unknown model chain/);
  assert.throws(() => getProvider("missing"), /Unknown model provider/);
  assert.throws(() => openCodeModelsFor("smart-match"), /without an OpenCode model/);
});

test("registry validation rejects duplicate entries, unknown providers and auth values at load", async () => {
  const mutations = [
    (reg) => reg.chains["smart-match"].models.push({ ...reg.chains["smart-match"].models[0] }),
    (reg) => { reg.chains["smart-match"].models[0].provider = "unknown-provider"; },
    (reg) => { reg.providers.groq.chatAuth = "none"; },
  ];
  for (const [index, mutate] of mutations.entries()) {
    const dir = mkdtempSync(join(tmpdir(), "ai-model-fallback-test-"));
    try {
      cpSync(new URL("../dist", import.meta.url), join(dir, "dist"), { recursive: true });
      const registryPath = join(dir, "dist", "registry.json");
      const invalidRegistry = JSON.parse(readFileSync(registryPath, "utf8"));
      mutate(invalidRegistry);
      writeFileSync(registryPath, JSON.stringify(invalidRegistry));
      await assert.rejects(import(`${pathToFileURL(join(dir, "dist", "index.js")).href}?case=${index}-${Date.now()}`));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});
