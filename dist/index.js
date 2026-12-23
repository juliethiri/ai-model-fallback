import registry from "./registry.json" with { type: "json" };
const KNOWN_PROVIDERS = [
    "azure-openai",
    "groq",
    "gemini",
    "openrouter",
    "deepseek",
];
const KNOWN_CHAINS = [
    "general-chat",
    "smart-match",
    "firm-narrative",
    "firm-report",
    "firm-assistant",
    "research-worker",
];
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function requireString(value, path) {
    if (typeof value !== "string" || value.trim().length === 0) {
        throw new TypeError(`${path} must be a non-empty string`);
    }
    return value;
}
function optionalString(value, path) {
    if (value === undefined)
        return undefined;
    return requireString(value, path);
}
const PROVIDER_APIS = ["azure-openai", "openai-chat", "gemini"];
const CHAT_AUTHS = ["api-key", "bearer"];
function parseRegistry(value) {
    if (!isRecord(value) || value.schemaVersion !== 1) {
        throw new TypeError("registry must be schemaVersion 1");
    }
    if (!isRecord(value.providers) || !isRecord(value.chains)) {
        throw new TypeError("registry must define providers and chains");
    }
    for (const section of ["providers", "chains"]) {
        const expected = section === "providers" ? KNOWN_PROVIDERS : KNOWN_CHAINS;
        const keys = Object.keys(value[section]);
        if (keys.length !== expected.length || expected.some((id) => !keys.includes(id))) {
            throw new TypeError(`registry.${section} must define exactly the known entries`);
        }
    }
    for (const providerId of KNOWN_PROVIDERS) {
        const raw = value.providers[providerId];
        const path = `providers.${providerId}`;
        if (!isRecord(raw))
            throw new TypeError(`${path} must be an object`);
        if (raw.id !== providerId)
            throw new TypeError(`${path}.id mismatch`);
        if (!Array.isArray(raw.keyEnv) || raw.keyEnv.length === 0) {
            throw new TypeError(`${path}.keyEnv must be a non-empty array`);
        }
        raw.keyEnv.forEach((name, index) => requireString(name, `${path}.keyEnv[${index}]`));
        if (new Set(raw.keyEnv).size !== raw.keyEnv.length) {
            throw new TypeError(`${path}.keyEnv must not repeat names`);
        }
        requireString(raw.label, `${path}.label`);
        requireString(raw.displayName, `${path}.displayName`);
        if (!PROVIDER_APIS.includes(raw.api)) {
            throw new TypeError(`${path}.api is not a known API type`);
        }
        if (!CHAT_AUTHS.includes(raw.chatAuth)) {
            throw new TypeError(`${path}.chatAuth is not a known auth style`);
        }
        if (raw.generateAuth !== undefined && raw.generateAuth !== "x-goog-api-key") {
            throw new TypeError(`${path}.generateAuth is not a known auth style`);
        }
        requireString(raw.dataNote, `${path}.dataNote`);
        for (const field of [
            "chatUrl",
            "generateUrl",
            "modelsUrl",
            "keyUrl",
            "endpointEnv",
            "deploymentEnv",
            "defaultDeployment",
            "apiVersion",
            "openCodeProvider",
        ]) {
            optionalString(raw[field], `${path}.${field}`);
        }
    }
    for (const chainId of KNOWN_CHAINS) {
        const raw = value.chains[chainId];
        const path = `chains.${chainId}`;
        if (!isRecord(raw) || !Array.isArray(raw.models) || raw.models.length === 0) {
            throw new TypeError(`${path}.models must be a non-empty array`);
        }
        requireString(raw.description, `${path}.description`);
        const seen = new Set();
        raw.models.forEach((entry, index) => {
            if (!isRecord(entry))
                throw new TypeError(`${path}.models[${index}] must be an object`);
            const provider = requireString(entry.provider, `${path}.models[${index}].provider`);
            if (!KNOWN_PROVIDERS.includes(provider)) {
                throw new TypeError(`${path}.models[${index}].provider is unknown`);
            }
            const model = requireString(entry.model, `${path}.models[${index}].model`);
            const key = `${provider}:${model}`;
            if (seen.has(key))
                throw new TypeError(`${path} has a duplicate model entry: ${key}`);
            seen.add(key);
            const openCodeModel = optionalString(entry.openCodeModel, `${path}.models[${index}].openCodeModel`);
            if (openCodeModel) {
                const openCodeProvider = value.providers[provider]?.openCodeProvider;
                if (typeof openCodeProvider !== "string"
                    || !openCodeModel.startsWith(`${openCodeProvider}/`)
                    || !openCodeModel.endsWith(`/${model}`)) {
                    throw new TypeError(`${path}.models[${index}].openCodeModel does not match provider/model`);
                }
            }
        });
    }
    return value;
}
function deepFreeze(value) {
    if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const nested of Object.values(value))
            deepFreeze(nested);
    }
    return value;
}
const parsed = deepFreeze(parseRegistry(registry));
/** Provider metadata keyed by provider ID. Contains no credentials. */
export const PROVIDERS = parsed.providers;
/** Named fallback chains keyed by chain ID. */
export const CHAINS = parsed.chains;
function chainRecord(chainId) {
    if (!Object.hasOwn(CHAINS, chainId)) {
        throw new RangeError(`Unknown model chain: ${String(chainId)}`);
    }
    return CHAINS[chainId];
}
/** Ordered provider/model entries for one job. */
export function getChain(chainId) {
    return chainRecord(chainId).models;
}
/** Metadata for one provider. */
export function getProvider(providerId) {
    if (!Object.hasOwn(PROVIDERS, providerId)) {
        throw new RangeError(`Unknown model provider: ${String(providerId)}`);
    }
    return PROVIDERS[providerId];
}
/** Ordered model IDs for one provider within a chain, without duplicates. */
export function modelsForProvider(chainId, providerId) {
    const seen = new Set();
    const models = [];
    for (const entry of getChain(chainId)) {
        if (entry.provider !== providerId || seen.has(entry.model))
            continue;
        seen.add(entry.model);
        models.push(entry.model);
    }
    return models;
}
/** Provider IDs in first-seen chain order. */
export function providersForChain(chainId) {
    const seen = new Set();
    const providers = [];
    for (const entry of getChain(chainId)) {
        if (seen.has(entry.provider))
            continue;
        seen.add(entry.provider);
        providers.push(entry.provider);
    }
    return providers;
}
/** Ordered OpenCode `--model` IDs for a chain where every entry defines one. */
export function openCodeModelsFor(chainId) {
    const entries = getChain(chainId);
    const missing = entries.filter((entry) => !entry.openCodeModel);
    if (missing.length > 0) {
        throw new RangeError(`Chain ${chainId} has entries without an OpenCode model`);
    }
    return entries.map((entry) => entry.openCodeModel);
}
