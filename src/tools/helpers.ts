/**
 * Shared helpers for tool implementations.
 */

import type { CognigyClient } from "../cognigy-client.js";

const OBJECT_ID = /^[a-f0-9]{24}$/i;

export function jsonResult(data: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

/**
 * Masks credentials in URL query strings. Error messages and logs from
 * third-party calls can contain the full request URL.
 */
export function redactUrlSecrets(text: string): string {
  return text.replace(
    /([?&][\w.-]*(?:token|key|secret|password|signature)=)[^&\s"'\\]+/gi,
    "$1[REDACTED]"
  );
}

/** Returns only the entries that were actually provided. */
export function definedOnly<T extends Record<string, unknown>>(values: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined)
  ) as Partial<T>;
}

// Endpoints and LLMs reference other resources by referenceId (UUID), while most
// tools return the regular _id. These accept either form.

export async function toFlowReferenceId(client: CognigyClient, flowId: string): Promise<string> {
  return OBJECT_ID.test(flowId) ? (await client.readFlow({ flowId })).referenceId : flowId;
}

export async function toAgentReferenceId(client: CognigyClient, aiAgentId: string): Promise<string> {
  return OBJECT_ID.test(aiAgentId)
    ? (await client.readAiAgent({ aiAgentId })).referenceId
    : aiAgentId;
}

export async function toLocaleReferenceId(client: CognigyClient, localeId: string): Promise<string> {
  return OBJECT_ID.test(localeId) ? (await client.readLocale({ localeId })).referenceId : localeId;
}

export async function toConnectionReferenceId(
  client: CognigyClient,
  connectionId: string
): Promise<string> {
  return OBJECT_ID.test(connectionId)
    ? (await client.readConnection({ connectionId })).referenceId
    : connectionId;
}

export async function getPrimaryLocaleReferenceId(
  client: CognigyClient,
  projectId: string
): Promise<string | undefined> {
  const { items } = await client.indexLocales({ projectId, limit: 100 });
  return (items.find((locale) => locale.primary) ?? items[0])?.referenceId;
}

/** Finds the endpoints in a project that target the given flow or AI Agent. */
export async function findEndpointsUsing(
  client: CognigyClient,
  projectId: string,
  referenceId: string
): Promise<Array<{ id: string; name: string }>> {
  const { items } = await client.indexEndpoints({ projectId, limit: 100 });
  return items
    .filter((endpoint) => endpoint.flowId === referenceId || endpoint.agentId === referenceId)
    .map((endpoint) => ({ id: endpoint._id, name: endpoint.name }));
}
