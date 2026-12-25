/**
 * update_endpoint tool
 * Updates an endpoint.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { definedOnly, jsonResult, toAgentReferenceId, toFlowReferenceId, toLocaleReferenceId } from "./helpers.js";

const inputSchema = z.object({
  endpointId: z.string().describe("The endpoint ID to update"),
  name: z.string().min(1).optional().describe("New name"),
  active: z.boolean().optional().describe("Whether the endpoint accepts traffic"),
  flowId: z.string().optional().describe("Switch the endpoint to this flow"),
  aiAgentId: z.string().optional().describe("Switch the endpoint to this AI Agent"),
  localeId: z.string().optional().describe("Switch the endpoint to this locale"),
  entrypoint: z
    .string()
    .optional()
    .describe("Snapshot ID to serve, or the project ID to serve the project's current state"),
  useAnalytics: z.boolean().optional().describe("Whether to store analytics"),
  useConversations: z.boolean().optional().describe("Whether to store conversations"),
  useContactProfiles: z.boolean().optional().describe("Whether to use contact profiles"),
  maskLogging: z.boolean().optional().describe("Whether to mask sensitive data in logs"),
  maskAnalytics: z.boolean().optional().describe("Whether to mask sensitive data in analytics"),
  maskIPAddress: z.boolean().optional().describe("Whether to mask user IP addresses"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without executing. Set to false to actually update the endpoint."),
});

export function registerUpdateEndpoint(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "update_endpoint",
    "Updates a Cognigy.AI endpoint: rename it, turn it on or off, or switch its flow, AI Agent, locale or snapshot. Changes affect live traffic immediately. MUTATING: Set dryRun=false to update.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (args) => {
      const { endpointId, dryRun, flowId, aiAgentId, localeId, ...options } = inputSchema.parse(args);

      if (flowId && aiAgentId) {
        return jsonResult({ error: "Provide only one of flowId or aiAgentId" }, true);
      }

      const changes: Record<string, unknown> = definedOnly(options);
      if (flowId) {
        changes.targetType = "flow";
        changes.flowId = await toFlowReferenceId(client, flowId);
      }
      if (aiAgentId) {
        changes.targetType = "agent";
        changes.agentId = await toAgentReferenceId(client, aiAgentId);
      }
      if (localeId) {
        changes.localeId = await toLocaleReferenceId(client, localeId);
      }

      if (Object.keys(changes).length === 0) {
        return jsonResult({ error: "Provide at least one field to update" }, true);
      }

      const existing = await client.readEndpoint({ endpointId });

      if (dryRun) {
        const before = existing as unknown as Record<string, unknown>;

        return jsonResult({
          dryRun: true,
          message: "Validation passed. Set dryRun=false to update the endpoint.",
          endpoint: { id: existing._id, name: existing.name },
          current: Object.fromEntries(Object.keys(changes).map((key) => [key, before[key]])),
          wouldUpdate: changes,
        });
      }

      await client.updateEndpoint({ endpointId, ...changes });

      return jsonResult({ updated: true, endpointId, changes });
    }
  );
}
