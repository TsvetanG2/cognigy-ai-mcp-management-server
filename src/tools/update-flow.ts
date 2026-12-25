/**
 * update_flow tool
 * Updates the name or description of a flow.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { definedOnly, jsonResult } from "./helpers.js";

const inputSchema = z.object({
  flowId: z.string().describe("The flow ID to update"),
  name: z.string().min(1).optional().describe("New name"),
  description: z.string().optional().describe("New description"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without executing. Set to false to actually update the flow."),
});

export function registerUpdateFlow(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "update_flow",
    "Updates the name or description of a Cognigy.AI flow. Use update_node to change the flow's content. MUTATING: Set dryRun=false to update.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (args) => {
      const { flowId, name, description, dryRun } = inputSchema.parse(args);
      const changes = definedOnly({ name, description });

      if (Object.keys(changes).length === 0) {
        return jsonResult({ error: "Provide at least one field to update" }, true);
      }

      const existing = await client.readFlow({ flowId });

      if (dryRun) {
        return jsonResult({
          dryRun: true,
          message: "Validation passed. Set dryRun=false to update the flow.",
          current: { id: existing._id, name: existing.name, description: existing.description },
          wouldUpdate: changes,
        });
      }

      await client.updateFlow({ flowId, ...changes });

      return jsonResult({ updated: true, flowId, changes });
    }
  );
}
