/**
 * create_flow tool
 * Creates an empty flow in a project.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { definedOnly, jsonResult } from "./helpers.js";

const inputSchema = z.object({
  projectId: z.string().describe("The project ID to create the flow in"),
  name: z.string().min(1).describe("Name of the new flow"),
  description: z.string().optional().describe("What the flow is for"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without executing. Set to false to actually create the flow."),
});

export function registerCreateFlow(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "create_flow",
    "Creates a new empty Cognigy.AI flow in a project. Use create_node afterwards to add content, or clone_flow to copy an existing flow. MUTATING: Set dryRun=false to create.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async (args) => {
      const { projectId, name, description, dryRun } = inputSchema.parse(args);
      const flow = { projectId, name, ...definedOnly({ description }) };

      if (dryRun) {
        return jsonResult({
          dryRun: true,
          message: "Validation passed. Set dryRun=false to create the flow.",
          wouldCreate: flow,
        });
      }

      const created = await client.createFlow(flow);

      return jsonResult({
        created: true,
        flow: { id: created._id, referenceId: created.referenceId, name: created.name },
      });
    }
  );
}
