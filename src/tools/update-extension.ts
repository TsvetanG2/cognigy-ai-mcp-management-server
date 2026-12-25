/**
 * update_extension tool
 * Updates extension settings (e.g., trusted code flag).
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";

const inputSchema = z.object({
  extensionId: z
    .string()
    .describe("The extension ID to update"),
  trustedCode: z
    .boolean()
    .optional()
    .describe("Enable trusted code execution (allows full Node.js API access)"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without updating. Set to false to actually update."),
});

// Cognigy removed this operation after client 2026.20, so it may be missing at runtime
type LegacyExtensionClient = {
  updateExtension?: (args: { extensionId: string; trustedCode: boolean }) => Promise<unknown>;
};

export function registerUpdateExtension(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "update_extension",
    "Updates Cognigy.AI Extension settings like trusted code flag. Use this to enable/disable full Node.js API access. Only works with @cognigy/rest-api-client 2026.20 or older, because Cognigy removed this operation. MUTATING: Set dryRun=false to update.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (args) => {
      const { extensionId, trustedCode, dryRun } = inputSchema.parse(args);

      const legacyClient = client as unknown as LegacyExtensionClient;
      if (typeof legacyClient.updateExtension !== "function") {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  error:
                    "The installed @cognigy/rest-api-client no longer supports updating extension settings. Change the trusted code setting in the Cognigy.AI UI instead.",
                  extensionId,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      // Verify the extension exists
      const existing = await client.readExtension({ extensionId }) as unknown as Record<string, unknown>;

      if (dryRun) {
        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  dryRun: true,
                  message: "Validation passed. Set dryRun=false to update the extension.",
                  existingExtension: {
                    _id: existing._id,
                    name: existing.name,
                    trustedCode: existing.trustedCode,
                  },
                  wouldUpdate: {
                    trustedCode: trustedCode !== undefined ? trustedCode : "(unchanged)",
                  },
                },
                null,
                2
              ),
            },
          ],
        };
      }

      // The update endpoint returns no body, so report what was sent
      await legacyClient.updateExtension({
        extensionId,
        trustedCode: trustedCode ?? false,
      });

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                updated: true,
                extensionId,
                trustedCode: trustedCode ?? false,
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
