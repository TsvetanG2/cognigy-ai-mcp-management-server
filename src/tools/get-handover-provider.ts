/**
 * get_handover_provider tool
 * Gets details of a specific handover provider.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";

const inputSchema = z.object({
  providerId: z
    .string()
    .describe("The handover provider ID to retrieve"),
});

// Deliberately broad: hiding a harmless setting is better than showing a credential
const SECRET_NAME = /token|key|secret|passw|credential|auth|bearer/i;

/** The API returns { key, value } entries, but documents plain { name: value } ones. */
function redactProperty(property: Record<string, unknown>): Record<string, unknown> {
  if (typeof property.key === "string") {
    const { key, value } = property;
    return { key, value: SECRET_NAME.test(key as string) ? "[REDACTED]" : value };
  }
  return Object.fromEntries(
    Object.entries(property).map(([name, value]) => [name, SECRET_NAME.test(name) ? "[REDACTED]" : value])
  );
}

export function registerGetHandoverProvider(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "get_handover_provider",
    "Gets detailed information about a specific Cognigy.AI handover provider. Returns provider type, configuration, and connection settings.",
    inputSchema.shape,
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (args) => {
      const { providerId } = inputSchema.parse(args);

      const provider = await client.readHandoverProvider({ handoverProviderId: providerId }) as unknown as Record<string, unknown>;

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                _id: provider._id,
                referenceId: provider.referenceId,
                name: provider.name,
                serviceId: provider.serviceId,
                properties: (provider.properties as Array<Record<string, unknown>> | undefined)?.map(redactProperty),
                provisioning: (provider.provisioning as { status?: string } | undefined)?.status,
                // Handover provider timestamps are in milliseconds, unlike most Cognigy resources
                createdAt: typeof provider.createdAt === "number"
                  ? new Date(provider.createdAt).toISOString()
                  : undefined,
                lastChangedAt: typeof provider.lastChangedAt === "number"
                  ? new Date(provider.lastChangedAt).toISOString()
                  : undefined,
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
