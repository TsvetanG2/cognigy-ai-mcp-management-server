/**
 * create_endpoint tool
 * Creates an endpoint for a flow or AI Agent.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { definedOnly, getPrimaryLocaleReferenceId, jsonResult, toAgentReferenceId, toFlowReferenceId, toLocaleReferenceId } from "./helpers.js";

const inputSchema = z.object({
  projectId: z.string().describe("The project ID to create the endpoint in"),
  name: z.string().min(1).describe("Name of the endpoint"),
  channel: z
    .string()
    .describe("Channel type, for example 'rest', 'webchat3', 'socket', 'voiceGateway2', 'whatsapp' or 'slack'"),
  flowId: z.string().optional().describe("The flow to run. Provide either flowId or aiAgentId."),
  aiAgentId: z.string().optional().describe("The AI Agent to run. Provide either flowId or aiAgentId."),
  localeId: z.string().optional().describe("The locale to use. Defaults to the project's primary locale."),
  snapshotId: z
    .string()
    .optional()
    .describe("Serve this snapshot instead of the project's current state"),
  active: z.boolean().default(true).describe("Whether the endpoint accepts traffic (default true)"),
  useAnalytics: z.boolean().optional().describe("Whether to store analytics"),
  useConversations: z.boolean().optional().describe("Whether to store conversations"),
  useContactProfiles: z.boolean().optional().describe("Whether to use contact profiles"),
  maskLogging: z.boolean().optional().describe("Whether to mask sensitive data in logs"),
  maskAnalytics: z.boolean().optional().describe("Whether to mask sensitive data in analytics"),
  maskIPAddress: z.boolean().optional().describe("Whether to mask user IP addresses"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without executing. Set to false to actually create the endpoint."),
});

export function registerCreateEndpoint(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "create_endpoint",
    "Creates a Cognigy.AI endpoint that exposes a flow or AI Agent on a channel such as REST or Webchat. Returns the URLToken used to call it. The endpoint is publicly reachable once active. MUTATING: Set dryRun=false to create.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async (args) => {
      const { dryRun, projectId, name, channel, flowId, aiAgentId, localeId, snapshotId, active, ...options } =
        inputSchema.parse(args);

      if (Boolean(flowId) === Boolean(aiAgentId)) {
        return jsonResult({ error: "Provide exactly one of flowId or aiAgentId" }, true);
      }

      const localeReferenceId = localeId
        ? await toLocaleReferenceId(client, localeId)
        : await getPrimaryLocaleReferenceId(client, projectId);

      const endpoint = {
        projectId,
        name,
        channel,
        entrypoint: snapshotId ?? projectId,
        active,
        ...(flowId
          ? { targetType: "flow" as const, flowId: await toFlowReferenceId(client, flowId) }
          : { targetType: "agent" as const, agentId: await toAgentReferenceId(client, aiAgentId!) }),
        ...definedOnly({ localeId: localeReferenceId, ...options }),
      };

      if (dryRun) {
        return jsonResult({
          dryRun: true,
          message: "Validation passed. Set dryRun=false to create the endpoint.",
          wouldCreate: endpoint,
        });
      }

      const created = await client.createEndpoint(
        endpoint as Parameters<CognigyClient["createEndpoint"]>[0]
      );

      return jsonResult({
        created: true,
        endpoint: {
          id: created._id,
          name: created.name,
          channel: created.channel,
          URLToken: created.URLToken,
          targetType: created.targetType,
          active: created.active,
        },
      });
    }
  );
}
