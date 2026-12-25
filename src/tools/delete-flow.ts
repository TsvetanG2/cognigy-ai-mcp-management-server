/**
 * delete_flow tool
 * Deletes a flow.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { findEndpointsUsing, jsonResult } from "./helpers.js";

const inputSchema = z.object({
  flowId: z.string().describe("The flow ID to delete"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without executing. Set to false to actually delete the flow."),
});

export function registerDeleteFlow(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "delete_flow",
    "Deletes a Cognigy.AI flow with all its nodes and intents. The dry run lists endpoints that use the flow and would stop working. WARNING: This is destructive and cannot be undone. MUTATING: Set dryRun=false to delete.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    async (args) => {
      const { flowId, dryRun } = inputSchema.parse(args);
      const existing = await client.readFlow({ flowId });

      if (dryRun) {
        // projectReference is returned by the API but missing from the client's types
        const { projectReference } = existing as unknown as { projectReference: string };

        return jsonResult({
          dryRun: true,
          message: "Validation passed. Set dryRun=false to delete the flow.",
          wouldDelete: { id: existing._id, name: existing.name },
          usedByEndpoints: await findEndpointsUsing(client, projectReference, existing.referenceId),
          warning: "Deleting a flow is permanent and removes all its nodes and intents.",
        });
      }

      await client.deleteFlow({ flowId });

      return jsonResult({ deleted: true, flowId, name: existing.name });
    }
  );
}
