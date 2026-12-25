/**
 * Tests for tools affected by methods removed from newer
 * @cognigy/rest-api-client versions.
 */

import { describe, it, expect, vi } from "vitest";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerGetConversationMetrics } from "../src/tools/get-conversation-metrics.js";
import { registerUpdateExtension } from "../src/tools/update-extension.js";
import type { CognigyClient } from "../src/cognigy-client.js";
import type { Config } from "../src/config.js";

type Result = { isError?: boolean; content: Array<{ text: string }> };
type Register = (server: McpServer, client: CognigyClient, config: Config) => void;

function getHandler(register: Register, client: object) {
  const tool = vi.fn();
  register({ tool } as unknown as McpServer, client as CognigyClient, {} as Config);
  return tool.mock.calls[0].at(-1) as (args: object) => Promise<Result>;
}

describe("get_conversation_metrics", () => {
  const items = [
    { conversations: 3, day: 1, month: 12, year: 2026, perChannel: [{ channel: "rest", conversations: 3 }] },
  ];

  it("should use the project counter when projectId is given", async () => {
    const client = { getPreAggregatedConversationCounter: vi.fn().mockResolvedValue({ items }) };
    const result = await getHandler(registerGetConversationMetrics, client)({ projectId: "p1", year: 2026, month: 12 });

    expect(client.getPreAggregatedConversationCounter).toHaveBeenCalledWith({ projectId: "p1", year: 2026, month: 12 });
    expect(JSON.parse(result.content[0].text)).toMatchObject({ scope: "project", metrics: items });
  });

  it("should use the organization counter when projectId is omitted", async () => {
    const client = { getPreAggregatedConversationCounterOrganisation: vi.fn().mockResolvedValue({ items }) };
    const result = await getHandler(registerGetConversationMetrics, client)({ year: 2026, month: 12 });

    expect(client.getPreAggregatedConversationCounterOrganisation).toHaveBeenCalledWith({ year: 2026, month: 12 });
    expect(JSON.parse(result.content[0].text)).toMatchObject({ scope: "organization", metrics: items });
  });
});

describe("update_extension", () => {
  const readExtension = vi.fn().mockResolvedValue({ _id: "e1", name: "ext", trustedCode: false });

  it.each([true, false])("should return an error when the client lacks the method (dryRun=%s)", async (dryRun) => {
    const result = await getHandler(registerUpdateExtension, { readExtension })({ extensionId: "e1", trustedCode: true, dryRun });

    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text).error).toContain("no longer supports");
  });

  it("should not update in dryRun mode by default", async () => {
    const updateExtension = vi.fn();
    const result = await getHandler(registerUpdateExtension, { readExtension, updateExtension })({ extensionId: "e1", trustedCode: true });

    expect(updateExtension).not.toHaveBeenCalled();
    expect(JSON.parse(result.content[0].text).dryRun).toBe(true);
  });

  it("should update when the client supports it and dryRun is false", async () => {
    const updateExtension = vi.fn().mockResolvedValue(undefined);
    await getHandler(registerUpdateExtension, { readExtension, updateExtension })({ extensionId: "e1", trustedCode: true, dryRun: false });

    expect(updateExtension).toHaveBeenCalledWith({ extensionId: "e1", trustedCode: true });
  });
});
