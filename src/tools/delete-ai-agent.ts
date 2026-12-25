/**
 * delete_ai_agent tool
 * Deletes an AI Agent.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { findEndpointsUsing, jsonResult } from "./helpers.js";

const inputSchema = z.object({
  aiAgentId: z.string().describe("The AI Agent ID to delete"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without executing. Set to false to actually delete the AI Agent."),
});

export function registerDeleteAiAgent(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "delete_ai_agent",
    "Deletes a Cognigy.AI AI Agent. The dry run lists endpoints and jobs that use the agent and would stop working. WARNING: This is destructive and cannot be undone. MUTATING: Set dryRun=false to delete.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    async (args) => {
      const { aiAgentId, dryRun } = inputSchema.parse(args);
      const existing = await client.readAiAgent({ aiAgentId });

      if (dryRun) {
        const [usedByEndpoints, jobs] = await Promise.all([
          findEndpointsUsing(client, existing.projectReference, existing.referenceId),
          client.getAiAgentJobsAndTools({ aiAgentId }),
        ]);

        return jsonResult({
          dryRun: true,
          message: "Validation passed. Set dryRun=false to delete the AI Agent.",
          wouldDelete: { id: existing._id, name: existing.name },
          usedByEndpoints,
          usedByJobs: jobs.map((job) => ({ id: job._id, label: job.label })),
          warning: "Deleting an AI Agent is permanent.",
        });
      }

      await client.deleteAiAgent({ aiAgentId });

      return jsonResult({ deleted: true, aiAgentId, name: existing.name });
    }
  );
}
