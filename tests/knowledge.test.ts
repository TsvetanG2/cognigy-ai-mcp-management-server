/**
 * Tests for knowledge authoring tools.
 */

import { describe, it, expect, vi } from "vitest";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerCreateKnowledgeChunk } from "../src/tools/create-knowledge-chunk.js";
import { registerCreateKnowledgeSource } from "../src/tools/create-knowledge-source.js";
import type { CognigyClient } from "../src/cognigy-client.js";
import type { Config } from "../src/config.js";

type Register = (server: McpServer, client: CognigyClient, config: Config) => void;

async function call(register: Register, client: object, args: object) {
  const tool = vi.fn();
  register({ tool } as unknown as McpServer, client as CognigyClient, {} as Config);
  const result = await tool.mock.calls[0].at(-1)(args);
  return { isError: result.isError as boolean | undefined, data: JSON.parse(result.content[0].text) };
}

const ids = { knowledgeStoreId: "store", sourceId: "source" };

describe("create_knowledge_chunk", () => {
  const createClient = () => ({
    readKnowledgeSource: vi.fn().mockResolvedValue({ chunkCount: 4 }),
    createKnowledgeChunk: vi.fn().mockResolvedValue({ _id: "chunk", order: 5 }),
  });

  it("should append to the source and send only supported fields", async () => {
    const client = createClient();
    await call(registerCreateKnowledgeChunk, client, { ...ids, text: "t", metadata: { a: "b" }, dryRun: false });

    expect(client.createKnowledgeChunk).toHaveBeenCalledWith({ ...ids, text: "t", order: 5, data: { a: "b" } });
  });

  it("should use the given order", async () => {
    const client = createClient();
    await call(registerCreateKnowledgeChunk, client, { ...ids, text: "t", order: 2, dryRun: false });

    expect(client.createKnowledgeChunk).toHaveBeenCalledWith({ ...ids, text: "t", order: 2 });
  });
});

describe("create_knowledge_source", () => {
  const base = { knowledgeStoreId: "store", name: "n", dryRun: false };
  const createClient = () => ({
    createKnowledgeSource: vi.fn().mockResolvedValue({ knowledgeSource: { _id: "source", name: "n", type: "manual" } }),
    createKnowledgeChunk: vi.fn().mockResolvedValue({}),
  });

  it("should store the text of a manual source as a chunk", async () => {
    const client = createClient();
    const { data } = await call(registerCreateKnowledgeSource, client, { ...base, text: "t", tags: ["x"] });

    expect(client.createKnowledgeSource).toHaveBeenCalledWith(expect.objectContaining({ metaData: { tags: ["x"] } }));
    expect(client.createKnowledgeChunk).toHaveBeenCalledWith({ ...ids, text: "t", order: 1 });
    expect(data).toMatchObject({ created: true, source: { _id: "source" }, textAdded: true });
  });

  it("should report the created source when adding its text fails", async () => {
    const client = createClient();
    client.createKnowledgeChunk.mockRejectedValue(new Error("no provider"));
    const { isError, data } = await call(registerCreateKnowledgeSource, client, { ...base, text: "t" });

    expect(isError).toBe(true);
    expect(data).toMatchObject({ created: true, source: { _id: "source" }, textAdded: false });
  });

  it("should return the ingestion task for URL sources", async () => {
    const client = createClient();
    client.createKnowledgeSource.mockResolvedValue({ taskData: { _id: "task", status: "queued" } });
    const { data } = await call(registerCreateKnowledgeSource, client, { ...base, type: "url", url: "https://example.com" });

    expect(data).toMatchObject({ started: true, taskId: "task" });
  });

  it("should require a url for URL sources", async () => {
    expect((await call(registerCreateKnowledgeSource, createClient(), { ...base, type: "url" })).isError).toBe(true);
  });
});
