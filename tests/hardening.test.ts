/**
 * Regression tests for input that broke, or could abuse, the published server.
 */

import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createCognigyClient, type CognigyClient } from "../src/cognigy-client.js";
import type { Config } from "../src/config.js";
import { registerTools } from "../src/tools/index.js";

type Handler = (args: object, extra?: unknown) => Promise<{ content: Array<{ text: string }> }>;

function tools(client: object): Map<string, Handler> {
  const registered = new Map<string, Handler>();
  const tool = (...definition: unknown[]) => registered.set(definition[0] as string, definition.at(-1) as Handler);
  registerTools({ tool } as unknown as McpServer, client as CognigyClient, {} as Config);
  return registered;
}

let api: Server | undefined;
afterEach(() => {
  api?.closeAllConnections();
  api?.close();
});

async function clientFor(listener: RequestListener) {
  api = createServer(listener);
  await new Promise<void>((resolve) => api!.listen(0, "127.0.0.1", resolve));
  const cognigyBaseUrl = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
  return createCognigyClient({ cognigyBaseUrl, cognigyApiKey: "test", isConfigured: true });
}

describe("unsafe IDs", () => {
  it.each(["../projects/p", "a/chart/nodes/b", "a?force=true", "a#", "..", "a%2f"])("should reject %s", async (flowId) => {
    const deleteFlow = vi.fn();

    await expect(tools({ deleteFlow }).get("delete_flow")!({ flowId, dryRun: false })).rejects.toThrow("Invalid flowId");
    expect(deleteFlow).not.toHaveBeenCalled();
  });

  it("should not send a free-text ID that escapes its path", async () => {
    const listener = vi.fn();
    const client = await clientFor(listener);

    await expect(
      tools(client).get("reset_context")!({ sessionId: "../../projects", userId: "u", flowReferenceId: "f", entrypoint: "p" })
    ).rejects.toThrow("Invalid ID");
    expect(listener).not.toHaveBeenCalled();
  });

  it.each([
    ["inject_context", { sessionId: "s?x=1/y", userId: "u", context: {} }, "/sessions/s%3Fx%3D1%2Fy/context/inject"],
    ["get_conversation", { sessionId: "s?x=1/y", projectId: "p" }, "/conversations/s%3Fx%3D1%2Fy?"],
  ])("%s should escape the session ID", async (name, args, path) => {
    const urls: string[] = [];
    const client = await clientFor((request, response) => {
      urls.push(request.url!);
      response.setHeader("content-type", "application/json");
      response.end('{"items":[]}');
    });
    await tools(client).get(name)!(args).catch(() => {});

    expect(urls[0]).toContain(path);
  });

  it("should still send normal requests", async () => {
    const urls: string[] = [];
    const client = await clientFor((request, response) => {
      urls.push(request.url!);
      response.setHeader("content-type", "application/json");
      response.end('{"items":[],"total":0}');
    });
    await tools(client).get("list_flows")!({ projectId: "p" });

    expect(urls).toEqual([expect.stringContaining("projectId=p")]);
  });
});

describe("dry runs", () => {
  it.each([
    ["delete_snapshot", { snapshotId: "s" }],
    ["restore_snapshot", { snapshotId: "s" }],
    ["package_snapshot", { snapshotId: "s" }],
    ["promote_snapshot", { snapshotId: "s" }],
    ["delete_package", { packageId: "k" }],
    ["merge_package", { packageId: "k", projectId: "p", resourceIds: ["r"], localeMapping: [] }],
  ])("%s should fail when the resource cannot be read", async (name, args) => {
    const missing = vi.fn().mockRejectedValue(new Error("not found"));

    await expect(tools({ readSnapshot: missing, readPackage: missing }).get(name)!(args)).rejects.toThrow("not found");
  });

  it("update_handover_provider should not show stored or new property values", async () => {
    const readHandoverProvider = vi.fn().mockResolvedValue({ properties: [{ key: "apiKey", value: "stored-secret" }] });
    const { content } = await tools({ readHandoverProvider }).get("update_handover_provider")!({
      projectId: "p", providerId: "h", properties: { token: "new-secret" },
    });

    expect(content[0].text).toContain("token");
    expect(content[0].text).not.toContain("secret");
  });
});

describe("waiting for a task", () => {
  const started = { _id: "t", status: "queued" };
  const readTask = vi.fn().mockRejectedValue(new Error("unavailable"));

  it.each([
    ["create_snapshot", { projectId: "p", name: "n" }, "createSnapshot"],
    ["delete_snapshot", { snapshotId: "s" }, "deleteSnapshot"],
    ["package_snapshot", { snapshotId: "s" }, "packageSnapshot"],
    ["promote_snapshot", { snapshotId: "s" }, "packageSnapshot"],
    ["restore_snapshot", { snapshotId: "s" }, "restoreSnapshot"],
    ["create_package", { projectId: "p", name: "n", resourceIds: ["r"] }, "createPackage"],
    ["delete_package", { packageId: "k" }, "deletePackage"],
    ["merge_package", { packageId: "k", projectId: "p", resourceIds: ["r"], localeMapping: [] }, "mergePackage"],
    ["run_playbook", { playbookId: "b", flowId: "f", localeId: "l", entrypoint: "p" }, "schedulePlaybook"],
    ["train_intents", { flowId: "f", localeId: "l" }, "trainIntents"],
  ])("%s should not report success when the status cannot be read", async (name, args, start) => {
    const read = vi.fn().mockResolvedValue({ name: "n" });
    const client = { readSnapshot: read, readPackage: read, readTask, [start]: vi.fn().mockResolvedValue(started) };
    vi.useFakeTimers();
    try {
      const result = tools(client).get(name)!({ ...args, dryRun: false });
      await vi.advanceTimersByTimeAsync(700_000);
      expect(JSON.parse((await result).content[0].text)).toMatchObject({ status: "timeout", taskId: "t" });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("get_handover_provider", () => {
  it("should hide values that look like credentials", async () => {
    const properties = [{ key: "apiKey", value: "stored-secret" }, { key: "authorization", value: "Bearer stored-secret" }, { password: "stored-secret", url: "https://example.com" }, { key: "messageTitle", value: "Hello" }];
    const readHandoverProvider = vi.fn().mockResolvedValue({ properties });
    const { content } = await tools({ readHandoverProvider }).get("get_handover_provider")!({ providerId: "h" });

    expect(content[0].text).toContain("Hello");
    expect(content[0].text).toContain("https://example.com");
    expect(content[0].text).not.toContain("stored-secret");
  });
});

describe("request timeout", () => {
  it("should explain a request that Cognigy never answers", async () => {
    const client = await clientFor(() => {});
    const adapter = (client as unknown as { getHttpAdapter(): { convertRequest: (...args: unknown[]) => Promise<{ timeout?: number }> } }).getHttpAdapter();
    const convertRequest = adapter.convertRequest;
    let configured: number | undefined;
    adapter.convertRequest = async (...args) => {
      const request = await convertRequest(...args);
      configured = request.timeout;
      return { ...request, timeout: 100 };
    };

    await expect(client.indexProjects({})).rejects.toThrow("did not respond");
    expect(configured).toBe(50_000);
  });
});
