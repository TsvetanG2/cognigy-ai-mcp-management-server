/**
 * update_connection tool
 * Updates an existing connection.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";

const inputSchema = z.object({
  connectionId: z
    .string()
    .describe("The connection ID to update"),
  fields: z
    .record(z.string(), z.string())
    .refine((fields) => Object.keys(fields).length > 0, "Provide at least one field")
    .describe("Connection field values to update as key-value pairs"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without updating. Set to false to actually update."),
});

export function registerUpdateConnection(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "update_connection",
    "Updates an existing Cognigy.AI connection. Use this to change credential values. Cognigy does not support renaming connections. MUTATING: Set dryRun=false to update.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (args) => {
      const { connectionId, fields, dryRun } = inputSchema.parse(args);

      // Verify the connection exists
      const existing = await client.readConnection({ connectionId }) as unknown as Record<string, unknown>;

      if (dryRun) {
        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  dryRun: true,
                  message: "Validation passed. Set dryRun=false to update the connection.",
                  existingConnection: {
                    _id: existing._id,
                    name: existing.name,
                    type: existing.type,
                  },
                  wouldUpdate: {
                    fields: Object.keys(fields),
                  },
                },
                null,
                2
              ),
            },
          ],
        };
      }

      // The update endpoint returns no body, so report what was sent (field names only, never values)
      await client.updateConnection({
        connectionId,
        fields,
      });

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                updated: true,
                connectionId,
                fieldsUpdated: Object.keys(fields),
                note: "Connection updated. Secret values are stored securely and not returned.",
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );
}
