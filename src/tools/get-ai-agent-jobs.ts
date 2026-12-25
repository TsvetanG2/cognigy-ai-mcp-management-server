/**
 * get_ai_agent_jobs tool
 * Lists the jobs and tools of an AI Agent.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { jsonResult } from "./helpers.js";

const inputSchema = z.object({
  aiAgentId: z.string().describe("The AI Agent ID"),
});

export function registerGetAiAgentJobs(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "get_ai_agent_jobs",
    "Lists the jobs a Cognigy.AI AI Agent performs in flows and the tools each job can call. Use get_node for the full configuration of a job or tool.",
    inputSchema.shape,
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (args) => {
      const { aiAgentId } = inputSchema.parse(args);
      const jobs = await client.getAiAgentJobsAndTools({ aiAgentId });

      // Only pick known fields: node configs are large and can contain credentials
      const summarize = (node: (typeof jobs)[number] | (typeof jobs)[number]["tools"][number]) => {
        const config = (node.config ?? {}) as Record<string, unknown>;

        return {
          id: node._id,
          type: node.type,
          label: node.label,
          name: config.name || undefined,
          toolId: config.toolId || undefined,
          description: config.description || undefined,
          isDisabled: node.isDisabled,
        };
      };

      return jsonResult({
        aiAgentId,
        total: jobs.length,
        jobs: jobs.map((job) => ({ ...summarize(job), tools: job.tools.map(summarize) })),
      });
    }
  );
}
