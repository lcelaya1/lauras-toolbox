import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { auth, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { forget, read, write } from "./store";

// Granola's official MCP server, the same one Claude's connector uses. Free plan: notes of the
// last 30 days, and 10 get_meetings an hour. The Toolbox only calls the two reading tools below.
const SERVER = "https://mcp.granola.ai/mcp";
const SCOPE = "openid profile email offline_access";

export const callbackUrl = (origin: string) => `${origin}/api/granola/callback`;

interface Login { state?: string; verifier?: string; onVerifier?: (v: string) => void; onRedirect?: (url: URL) => void; fresh?: boolean }

function provider(origin: string, login: Login = {}): OAuthClientProvider {
  return {
    redirectUrl: callbackUrl(origin),
    clientMetadata: {
      client_name: "Laura's Toolbox",
      redirect_uris: [callbackUrl(origin)],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: SCOPE,
    },
    state: () => login.state ?? "",
    clientInformation: () => read("client"),
    saveClientInformation: (info) => write("client", info),
    tokens: () => (login.fresh ? undefined : read("tokens")),
    saveTokens: (tokens) => write("tokens", tokens),
    codeVerifier: () => login.verifier ?? "",
    saveCodeVerifier: (v) => login.onVerifier?.(v),
    redirectToAuthorization: (url) => login.onRedirect?.(url), // while syncing there is nobody to send: the call fails as unauthorized
    invalidateCredentials: async (scope) => {
      if (scope === "all") await forget("client", "tokens");
      else if (scope === "client" || scope === "tokens") await forget(scope);
    },
  };
}

/** Where to send Laura to sign in to Granola, and what the callback needs to finish. */
export async function startLogin(origin: string, state: string): Promise<{ url: URL; verifier: string }> {
  let url: URL | undefined, verifier = "";
  await auth(provider(origin, { state, fresh: true, onVerifier: (v) => { verifier = v; }, onRedirect: (u) => { url = u; } }), { serverUrl: SERVER, scope: SCOPE });
  if (!url) throw new Error("Granola gave no sign-in address");
  return { url, verifier };
}

export async function finishLogin(origin: string, code: string, verifier: string): Promise<void> {
  await auth(provider(origin, { verifier }), { serverUrl: SERVER, scope: SCOPE, authorizationCode: code });
}

/** Runs `work` with a function that calls one of Granola's tools and returns its text. */
export async function withGranola<T>(origin: string, work: (call: (tool: string, args: Record<string, unknown>) => Promise<string>, tools: () => Promise<Tool[]>) => Promise<T>): Promise<T> {
  const client = new Client({ name: "lauras-toolbox", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(SERVER), { authProvider: provider(origin) }));
  try {
    return await work(async (tool, args) => {
      const res = await client.callTool({ name: tool, arguments: args }, undefined, { timeout: 25_000 });
      const text = (res.content as { type: string; text?: string }[]).map((c) => (c.type === "text" ? c.text ?? "" : "")).join("\n");
      if (res.isError) throw new Error(`Granola ${tool}: ${text.slice(0, 200)}`);
      return text;
    }, async () => (await client.listTools()).tools);
  } finally {
    await client.close().catch(() => undefined);
  }
}
