/**
 * Regression tests for LLM, connection and handover updates, based on what the
 * live API accepts.
 */

import { describe, it, expect, vi } from "vitest";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerCreateLlm } from "../src/tools/create-llm.js";
import { registerUpdateConnection } from "../src/tools/update-connection.js";
import { registerUpdateHandoverProvider } from "../src/tools/update-handover-provider.js";
import { registerUploadExtension } from "../src/tools/upload-extension.js";
import { registerUpdateExtensionPackage } from "../src/tools/update-extension-package.js";
import { registerRunKnowledgeConnector } from "../src/tools/run-knowledge-connector.js";
import { registerGetTask } from "../src/tools/get-task.js";
import { registerTestLlmConnection } from "../src/tools/test-llm-connection.js";
import { registerGetExtension } from "../src/tools/get-extension.js";
import { redactUrlSecrets } from "../src/tools/helpers.js";
import type { CognigyClient } from "../src/cognigy-client.js";
import type { Config } from "../src/config.js";

type Register = (server: McpServer, client: CognigyClient, config: Config) => void;

async function call(register: Register, client: object, args: object) {
  const tool = vi.fn();
  register({ tool } as unknown as McpServer, client as CognigyClient, {} as Config);
  const result = await tool.mock.calls[0].at(-1)({ ...args, dryRun: false });
  return { isError: result.isError as boolean | undefined, text: result.content[0].text as string };
}

const CONNECTION = "a".repeat(24);

describe("create_llm", () => {
  it("should convert the connection ID to a reference ID", async () => {
    const client = {
      readConnection: vi.fn().mockResolvedValue({ referenceId: "connection-ref" }),
      createLargeLanguageModel: vi.fn().mockResolvedValue({ _id: "llm" }),
    };
    await call(registerCreateLlm, client, { projectId: "p", name: "n", provider: "openAI", modelType: "gpt-4o", connectionId: CONNECTION });

    expect(client.createLargeLanguageModel).toHaveBeenCalledWith(expect.objectContaining({ connectionId: "connection-ref" }));
  });
});

describe("update_connection", () => {
  it("should send only fields and never return their values", async () => {
    const client = { readConnection: vi.fn().mockResolvedValue({}), updateConnection: vi.fn() };
    const { text } = await call(registerUpdateConnection, client, { connectionId: CONNECTION, fields: { apiKey: "secret-value" } });

    expect(client.updateConnection).toHaveBeenCalledWith({ connectionId: CONNECTION, fields: { apiKey: "secret-value" } });
    expect(text).not.toContain("secret-value");
  });
});

describe("update_handover_provider", () => {
  it("should resend the current properties when only renaming", async () => {
    const properties = [{ key: "url", value: "https://example.com" }];
    const client = {
      readHandoverProvider: vi.fn().mockResolvedValue({ properties }),
      updateHandoverProvider: vi.fn().mockResolvedValue({}),
    };
    await call(registerUpdateHandoverProvider, client, { projectId: "p", providerId: "h", name: "new" });

    expect(client.updateHandoverProvider).toHaveBeenCalledWith({ handoverProviderId: "h", projectId: "p", name: "new", properties });
  });
});

describe("upload_extension", () => {
  it("should flag a failed upload as an error", async () => {
    const client = {
      uploadExtension: vi.fn().mockResolvedValue({ _id: "task" }),
      readTask: vi.fn().mockResolvedValue({ status: "error", failReason: "bad package" }),
    };
    const { isError, text } = await call(registerUploadExtension, client, { projectId: "p", url: "https://example.com/x.tar.gz" });

    expect(isError).toBe(true);
    expect(text).toContain("bad package");
  });
});

describe("update_extension_package", () => {
  it("should send the required project ID", async () => {
    const client = {
      readExtension: vi.fn().mockResolvedValue({}),
      updateExtensionPackage: vi.fn().mockResolvedValue({ _id: "task" }),
      readTask: vi.fn().mockResolvedValue({ status: "done" }),
    };
    await call(registerUpdateExtensionPackage, client, { projectId: "p", extensionId: "e", url: "u" });

    expect(client.updateExtensionPackage).toHaveBeenCalledWith({ projectId: "p", extension: "e", url: "u" });
  });
});

describe("credentials in error messages", () => {
  const failReason = "HTTP 401: https://api.example.com/v3?token=secret-value&url=x&api_key=secret-value";
  const readTask = vi.fn().mockResolvedValue({ status: "error", failReason });

  it("should be masked by run_knowledge_connector", async () => {
    const client = {
      readKnowledgeConnector: vi.fn().mockResolvedValue({}),
      runKnowledgeConnector: vi.fn().mockResolvedValue({ _id: "task" }),
      readTask,
    };
    const { text } = await call(registerRunKnowledgeConnector, client, { knowledgeStoreId: "s", connectorId: "c" });

    expect(text).toContain("HTTP 401");
    expect(text).not.toContain("secret-value");
  });

  it("should be masked by get_task", async () => {
    const { text } = await call(registerGetTask, { readTask }, { taskId: "t" });

    expect(text).toContain("token=[REDACTED]&url=x");
    expect(text).not.toContain("secret-value");
  });
});

describe("test_llm_connection", () => {
  const run = async (result: Record<string, unknown>) => {
    const client = {
      readLargeLanguageModel: vi.fn().mockResolvedValue({ _id: "l" }),
      testLargeLanguageModel: vi.fn().mockResolvedValue(result),
    };
    const { text } = await call(registerTestLlmConnection, client, { largeLanguageModelId: "l" });
    return JSON.parse(text);
  };

  it("should report rejected credentials as a failure", async () => {
    const result = await run({ isCredentialsValid: false, msg: "Incorrect API key provided" });

    expect(result).toMatchObject({ success: false, error: "Incorrect API key provided" });
  });

  it("should report valid credentials as a success", async () => {
    expect(await run({ isCredentialsValid: true, msg: "ok" })).toMatchObject({ success: true });
  });
});

describe("get_extension", () => {
  const connector = { type: "web", fields: [{ key: "urls", type: "textArray" }] };

  it.each([
    ["an array", [connector], 1],
    ["a single object", connector, 1],
    ["nothing", undefined, 0],
  ])("should list knowledge connectors when the API returns %s", async (_case, knowledge, count) => {
    const client = { readExtension: vi.fn().mockResolvedValue({ _id: "e", knowledge }) };
    const { text } = await call(registerGetExtension, client, { extensionId: "e" });

    expect(JSON.parse(text).knowledgeConnectors ?? []).toHaveLength(count);
  });
});

describe("redactUrlSecrets", () => {
  it("should mask the whole value when it contains an apostrophe", () => {
    expect(redactUrlSecrets("https://h/x?token=abc'def&url=x")).toBe("https://h/x?token=[REDACTED]&url=x");
  });
});
