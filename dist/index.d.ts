export type ProviderId = "azure-openai" | "groq" | "gemini" | "openrouter" | "deepseek";
export type ChainId = "general-chat" | "smart-match" | "firm-narrative" | "firm-report" | "firm-assistant" | "research-worker";
export type ProviderApi = "azure-openai" | "openai-chat" | "gemini";
export type ChatAuth = "api-key" | "bearer";
export type GenerateAuth = "x-goog-api-key";
export interface ProviderDefinition {
    readonly id: ProviderId;
    /** Name used by existing application adapters and provenance fields. */
    readonly label: string;
    readonly displayName: string;
    readonly api: ProviderApi;
    /** Auth style for `chatUrl` or Azure chat invocations. */
    readonly chatAuth: ChatAuth;
    /** Auth style for direct Gemini `generateUrl` calls. */
    readonly generateAuth?: GenerateAuth;
    /** Server-side environment variable names accepted for this provider, in priority order. */
    readonly keyEnv: readonly string[];
    readonly chatUrl?: string;
    readonly generateUrl?: string;
    readonly modelsUrl?: string;
    readonly keyUrl?: string;
    readonly endpointEnv?: string;
    readonly deploymentEnv?: string;
    readonly defaultDeployment?: string;
    readonly apiVersion?: string;
    readonly openCodeProvider?: string;
    readonly dataNote: string;
}
export interface ChainModel {
    readonly provider: ProviderId;
    readonly model: string;
    /** Provider-qualified model ID for OpenCode's `--model` argument, when used. */
    readonly openCodeModel?: string;
}
export interface ModelChain {
    readonly description: string;
    readonly models: readonly ChainModel[];
}
export interface Registry {
    readonly schemaVersion: number;
    readonly providers: Readonly<Record<ProviderId, ProviderDefinition>>;
    readonly chains: Readonly<Record<ChainId, ModelChain>>;
}
/** Provider metadata keyed by provider ID. Contains no credentials. */
export declare const PROVIDERS: Readonly<Record<ProviderId, ProviderDefinition>>;
/** Named fallback chains keyed by chain ID. */
export declare const CHAINS: Readonly<Record<ChainId, ModelChain>>;
/** Ordered provider/model entries for one job. */
export declare function getChain(chainId: ChainId): readonly ChainModel[];
/** Metadata for one provider. */
export declare function getProvider(providerId: ProviderId): ProviderDefinition;
/** Ordered model IDs for one provider within a chain, without duplicates. */
export declare function modelsForProvider(chainId: ChainId, providerId: ProviderId): string[];
/** Provider IDs in first-seen chain order. */
export declare function providersForChain(chainId: ChainId): ProviderId[];
/** Ordered OpenCode `--model` IDs for a chain where every entry defines one. */
export declare function openCodeModelsFor(chainId: ChainId): string[];
