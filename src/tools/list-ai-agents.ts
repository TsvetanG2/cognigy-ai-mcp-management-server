/**
 * list_ai_agents tool
 * Lists AI Agents in a project.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { jsonResult } from "./helpers.js";

const inputSchema = z.object({
  projectId: z.string().describe("The project ID"),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(25)
    .describe("Maximum number of results to return (1-100, default 25)"),
});

export function registerListAiAgents(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "list_ai_agents",
    "Lists all AI Agents in a Cognigy.AI project. Use this to find agent IDs before reading, updating or connecting an agent to an endpoint.",
    inputSchema.shape,
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (args) => {
      const { projectId, limit } = inputSchema.parse(args);
      const result = await client.indexAiAgents({ projectId, limit });

      return jsonResult({
        projectId,
        total: result.total,
        returned: result.items.length,
        nextCursor: result.nextCursor,
        aiAgents: result.items.map((agent) => ({
          id: agent._id,
          referenceId: agent.referenceId,
          name: agent.name,
          description: agent.description,
          lastChanged: agent.lastChanged,
        })),
      });
    }
  );
}
