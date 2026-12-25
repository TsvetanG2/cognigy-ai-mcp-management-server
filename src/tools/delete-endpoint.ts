/**
 * delete_endpoint tool
 * Deletes an endpoint.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { jsonResult } from "./helpers.js";

const inputSchema = z.object({
  endpointId: z.string().describe("The endpoint ID to delete"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without executing. Set to false to actually delete the endpoint."),
});

export function registerDeleteEndpoint(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "delete_endpoint",
    "Deletes a Cognigy.AI endpoint, so its channel stops working. To pause it instead, use update_endpoint with active=false. WARNING: This is destructive and the URL cannot be recovered. MUTATING: Set dryRun=false to delete.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    async (args) => {
      const { endpointId, dryRun } = inputSchema.parse(args);
      const existing = await client.readEndpoint({ endpointId });

      if (dryRun) {
        return jsonResult({
          dryRun: true,
          message: "Validation passed. Set dryRun=false to delete the endpoint.",
          wouldDelete: {
            id: existing._id,
            name: existing.name,
            channel: existing.channel,
            active: existing.active,
          },
          warning: "Deleting an endpoint is permanent. Clients using its URL will stop working.",
        });
      }

      await client.deleteEndpoint({ endpointId });

      return jsonResult({ deleted: true, endpointId, name: existing.name });
    }
  );
}
