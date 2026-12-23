# ai-model-fallback

One shared registry of model providers and named fallback chains for projects
that call LLMs. It contains no credentials and makes no network calls.

## Install and use

Install a tagged archive from the public GitHub repository:

```sh
npm install https://github.com/juliethiri/ai-model-fallback/archive/refs/tags/v0.1.0.tar.gz
```

```ts
import {
  getChain,
  getProvider,
  modelsForProvider,
  openCodeModelsFor,
  providersForChain,
} from "ai-model-fallback";

const narrativeModels = getChain("firm-narrative");
const groqModels = modelsForProvider("firm-narrative", "groq");
const narrativeProviders = providersForChain("firm-narrative");
const workerModels = openCodeModelsFor("research-worker");
const gemini = getProvider("gemini");
```

`PROVIDERS` and `CHAINS` are read-only. `getChain`, `providersForChain` and
`modelsForProvider` preserve the order in `src/registry.json`. Keys stay in
each deployment's environment using the names in `provider.keyEnv`.

## Current chains

| Chain | Order |
|---|---|
| `general-chat` | Groq models, Gemini models, OpenRouter free router, DeepSeek Flash |
| `smart-match` | Groq `openai/gpt-oss-20b`, Gemini `gemini-2.5-flash`, OpenRouter `openrouter/free`, DeepSeek `deepseek-flash` |
| `firm-narrative` | Azure OpenAI `gpt-4o`, Groq `openai/gpt-oss-120b`, OpenRouter `anthropic/claude-sonnet-4.6`, DeepSeek `deepseek-flash`, Gemini `gemini-2.5-flash` |
| `firm-report` | Groq `openai/gpt-oss-120b`, OpenRouter `anthropic/claude-sonnet-4.6`, DeepSeek `deepseek-flash`, Gemini `gemini-2.5-flash` |
| `firm-assistant` | Azure OpenAI `gpt-4o`, Groq `openai/gpt-oss-120b`, Gemini `gemini-2.5-flash`, DeepSeek `deepseek-flash`, OpenRouter `anthropic/claude-sonnet-4.6` |
| `research-worker` | Gemini `gemini-3.5-flash-lite`, OpenRouter `openrouter/free` as OpenCode model IDs |

## Data rules

Model routing is not a privacy approval. Before sending personal, firm or
requester data, confirm the provider account and terms for the exact route:

- Google's unpaid Gemini terms forbid personal information and require Paid
  Services for UK API clients.
- OpenRouter's free router can reach endpoints that retain or train on data;
  configure zero-data-retention-only or approved endpoints first.
- Azure deployments should keep the existing firm-data policy gate; a change
  to this package does not change application authorisation or policy.

## Updating a chain

1. Edit `src/registry.json`.
2. Run `npm test` (typecheck/build plus contract tests) and `npm pack --dry-run`.
3. Commit the source and rebuilt `dist/`, tag the new version, and update the
   archive URL in consumers deliberately. The tag must match `package.json`.
4. Run the OpenCode model-fallback checker to verify provider model lists,
   keys and smoke calls.

Deno edge functions can import the same built module from the tag's raw URL,
for example
`https://raw.githubusercontent.com/juliethiri/ai-model-fallback/v0.1.0/dist/index.js`.
