/**
 * Tests for flow, AI Agent and endpoint authoring tools.
 */

import { describe, it, expect, vi } from "vitest";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerCreateFlow } from "../src/tools/create-flow.js";
import { registerUpdateFlow } from "../src/tools/update-flow.js";
import { registerDeleteFlow } from "../src/tools/delete-flow.js";
import { registerCreateAiAgent } from "../src/tools/create-ai-agent.js";
import { registerUpdateAiAgent } from "../src/tools/update-ai-agent.js";
import { registerDeleteAiAgent } from "../src/tools/delete-ai-agent.js";
import { registerGetAiAgentJobs } from "../src/tools/get-ai-agent-jobs.js";
import { registerListAiAgentTemplates } from "../src/tools/list-ai-agent-templates.js";
import { registerHireAiAgent } from "../src/tools/hire-ai-agent.js";
import { registerCreateEndpoint } from "../src/tools/create-endpoint.js";
import { registerUpdateEndpoint } from "../src/tools/update-endpoint.js";
import { registerDeleteEndpoint } from "../src/tools/delete-endpoint.js";
import type { CognigyClient } from "../src/cognigy-client.js";
import type { Config } from "../src/config.js";

type Register = (server: McpServer, client: CognigyClient, config: Config) => void;

const PROJECT = "a".repeat(24);
const FLOW = "b".repeat(24);
const AGENT = "c".repeat(24);
const ENDPOINT = "d".repeat(24);
const FLOW_REF = "11111111-1111-4111-8111-111111111111";
const AGENT_REF = "22222222-2222-4222-8222-222222222222";
const LOCALE_REF = "33333333-3333-4333-8333-333333333333";

function createClient() {
  const flow = { _id: FLOW, referenceId: FLOW_REF, name: "Flow", projectReference: PROJECT };
  const agent = {
    _id: AGENT,
    referenceId: AGENT_REF,
    name: "Agent",
    projectReference: PROJECT,
    speakingStyle: { completeness: "balanced", formality: "balanced" },
    safetySettings: { avoidHarmfulContent: true, avoidUngroundedContent: true },
  };
  const endpoint = { _id: ENDPOINT, name: "Endpoint", channel: "rest", active: true, flowId: FLOW_REF, agentId: "" };
  return {
    readFlow: vi.fn().mockResolvedValue(flow),
    createFlow: vi.fn().mockResolvedValue(flow),
    updateFlow: vi.fn(),
    deleteFlow: vi.fn(),
    readAiAgent: vi.fn().mockResolvedValue(agent),
    createAiAgent: vi.fn().mockResolvedValue(agent),
    updateAiAgent: vi.fn(),
    deleteAiAgent: vi.fn(),
    getAiAgentJobsAndTools: vi.fn().mockResolvedValue([
      {
        _id: "job",
        type: "aiAgentJob",
        label: "Support",
        config: { apiKey: "job-secret" },
        tools: [{ _id: "tool", type: "aiAgentJobTool", label: "Tool", config: { toolId: "lookup", apiKey: "tool-secret" } }],
      },
    ]),
    getAiAgentHiringTemplates: vi.fn().mockResolvedValue({
      templates: [{ templateId: "t1", aiAgentName: "Template", aiAgentDescription: "d", aiAgentImage: "data:image/png;base64,AAAA" }],
    }),
    hireAiAgent: vi.fn().mockResolvedValue({ _id: "task", status: "queued" }),
    readEndpoint: vi.fn().mockResolvedValue(endpoint),
    createEndpoint: vi.fn().mockResolvedValue({ ...endpoint, URLToken: "url-token" }),
    updateEndpoint: vi.fn(),
    deleteEndpoint: vi.fn(),
    indexEndpoints: vi.fn().mockResolvedValue({
      items: [endpoint, { ...endpoint, _id: "other", flowId: "", agentId: AGENT_REF, name: "Agent endpoint" }],
    }),
    indexLocales: vi.fn().mockResolvedValue({
      items: [{ referenceId: "secondary", primary: false }, { referenceId: LOCALE_REF, primary: true }],
    }),
  };
}

type MockClient = ReturnType<typeof createClient>;

async function call(register: Register, client: MockClient, args: object) {
  const tool = vi.fn();
  register({ tool } as unknown as McpServer, client as unknown as CognigyClient, {} as Config);
  const result = await tool.mock.calls[0].at(-1)(args);
  return { isError: result.isError as boolean | undefined, text: result.content[0].text as string, data: JSON.parse(result.content[0].text) };
}

const mutations: Array<[string, Register, keyof MockClient, object]> = [
  ["create_flow", registerCreateFlow, "createFlow", { projectId: PROJECT, name: "n" }],
  ["update_flow", registerUpdateFlow, "updateFlow", { flowId: FLOW, name: "n" }],
  ["delete_flow", registerDeleteFlow, "deleteFlow", { flowId: FLOW }],
  ["create_ai_agent", registerCreateAiAgent, "createAiAgent", { projectId: PROJECT, name: "n" }],
  ["update_ai_agent", registerUpdateAiAgent, "updateAiAgent", { aiAgentId: AGENT, name: "n" }],
  ["delete_ai_agent", registerDeleteAiAgent, "deleteAiAgent", { aiAgentId: AGENT }],
  ["hire_ai_agent", registerHireAiAgent, "hireAiAgent", { projectId: PROJECT, templateId: "t1" }],
  ["create_endpoint", registerCreateEndpoint, "createEndpoint", { projectId: PROJECT, name: "n", channel: "rest", flowId: FLOW }],
  ["update_endpoint", registerUpdateEndpoint, "updateEndpoint", { endpointId: ENDPOINT, active: false }],
  ["delete_endpoint", registerDeleteEndpoint, "deleteEndpoint", { endpointId: ENDPOINT }],
];

describe("dryRun", () => {
  it.each(mutations)("%s should not mutate by default", async (_name, register, method, args) => {
    const client = createClient();
    const { data } = await call(register, client, args);

    expect(data.dryRun).toBe(true);
    expect(client[method]).not.toHaveBeenCalled();
  });

  it.each(mutations)("%s should mutate once when dryRun=false", async (_name, register, method, args) => {
    const client = createClient();
    const { isError } = await call(register, client, { ...args, dryRun: false });

    expect(isError).toBeUndefined();
    expect(client[method]).toHaveBeenCalledTimes(1);
  });
});

describe("updates", () => {
  it.each([
    ["update_flow", registerUpdateFlow, { flowId: FLOW }],
    ["update_ai_agent", registerUpdateAiAgent, { aiAgentId: AGENT }],
    ["update_endpoint", registerUpdateEndpoint, { endpointId: ENDPOINT }],
  ] as Array<[string, Register, object]>)("%s should reject a call without changes", async (_name, register, args) => {
    expect((await call(register, createClient(), { ...args, dryRun: false })).isError).toBe(true);
  });

  it("update_ai_agent should keep nested settings that were not provided", async () => {
    const client = createClient();
    await call(registerUpdateAiAgent, client, {
      aiAgentId: AGENT,
      speakingStyle: { formality: "formal" },
      safetySettings: { avoidUngroundedContent: false },
      dryRun: false,
    });

    expect(client.updateAiAgent).toHaveBeenCalledWith({
      aiAgentId: AGENT,
      speakingStyle: { completeness: "balanced", formality: "formal" },
      safetySettings: { avoidHarmfulContent: true, avoidUngroundedContent: false },
    });
  });
});

describe("create_ai_agent", () => {
  it("should complete a partial speaking style", async () => {
    const client = createClient();
    await call(registerCreateAiAgent, client, {
      projectId: PROJECT,
      name: "n",
      speakingStyle: { formality: "formal" },
      dryRun: false,
    });

    expect(client.createAiAgent).toHaveBeenCalledWith({
      projectId: PROJECT,
      name: "n",
      speakingStyle: { completeness: "balanced", formality: "formal" },
    });
  });
});

describe("create_endpoint", () => {
  const base = { projectId: PROJECT, name: "n", channel: "rest", dryRun: false };

  it("should convert the flow ID to a reference ID and use the primary locale", async () => {
    const client = createClient();
    const { data } = await call(registerCreateEndpoint, client, { ...base, flowId: FLOW });

    expect(client.createEndpoint).toHaveBeenCalledWith({
      projectId: PROJECT,
      name: "n",
      channel: "rest",
      entrypoint: PROJECT,
      active: true,
      targetType: "flow",
      flowId: FLOW_REF,
      localeId: LOCALE_REF,
    });
    expect(data.endpoint.URLToken).toBe("url-token");
  });

  it("should accept a reference ID and target an AI Agent", async () => {
    const client = createClient();
    await call(registerCreateEndpoint, client, { ...base, aiAgentId: AGENT_REF });

    expect(client.readAiAgent).not.toHaveBeenCalled();
    expect(client.createEndpoint).toHaveBeenCalledWith(expect.objectContaining({ targetType: "agent", agentId: AGENT_REF }));
  });

  it.each([{}, { flowId: FLOW, aiAgentId: AGENT }])("should require exactly one target (%o)", async (target) => {
    const client = createClient();

    expect((await call(registerCreateEndpoint, client, { ...base, ...target })).isError).toBe(true);
    expect(client.createEndpoint).not.toHaveBeenCalled();
  });
});

describe("usage reports and output shaping", () => {
  it("delete dry runs should list only the endpoints that use the resource", async () => {
    const flow = await call(registerDeleteFlow, createClient(), { flowId: FLOW });
    const agent = await call(registerDeleteAiAgent, createClient(), { aiAgentId: AGENT });

    expect(flow.data.usedByEndpoints).toEqual([{ id: ENDPOINT, name: "Endpoint" }]);
    expect(agent.data.usedByEndpoints).toEqual([{ id: "other", name: "Agent endpoint" }]);
    expect(agent.data.usedByJobs).toEqual([{ id: "job", label: "Support" }]);
  });

  it("get_ai_agent_jobs should not expose node configs", async () => {
    const { text, data } = await call(registerGetAiAgentJobs, createClient(), { aiAgentId: AGENT });

    expect(data.jobs[0].tools[0].toolId).toBe("lookup");
    expect(text).not.toContain("secret");
  });

  it("list_ai_agent_templates should leave out images", async () => {
    expect((await call(registerListAiAgentTemplates, createClient(), {})).text).not.toContain("base64");
  });

  it("hire_ai_agent should reject an unknown template", async () => {
    const client = createClient();
    const { isError, data } = await call(registerHireAiAgent, client, { projectId: PROJECT, templateId: "nope", dryRun: false });

    expect(isError).toBe(true);
    expect(data.availableTemplateIds).toEqual(["t1"]);
    expect(client.hireAiAgent).not.toHaveBeenCalled();
  });
});
