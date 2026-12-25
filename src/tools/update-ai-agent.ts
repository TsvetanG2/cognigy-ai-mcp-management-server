/**
 * update_ai_agent tool
 * Updates an AI Agent.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { definedOnly, jsonResult } from "./helpers.js";

const inputSchema = z.object({
  aiAgentId: z.string().describe("The AI Agent ID to update"),
  name: z.string().min(1).optional().describe("New name"),
  description: z.string().max(1000).optional().describe("What the agent is and does (max 1000 characters)"),
  instructions: z
    .string()
    .max(1000)
    .optional()
    .describe("Instructions the agent follows in every job (max 1000 characters)"),
  speakingStyle: z
    .object({
      completeness: z.string().optional().describe("For example 'concise' or 'balanced'"),
      formality: z.string().optional().describe("For example 'formal' or 'balanced'"),
    })
    .optional()
    .describe("How the agent speaks"),
  safetySettings: z
    .object({
      avoidHarmfulContent: z.boolean().optional(),
      avoidUngroundedContent: z.boolean().optional(),
      avoidCopyrightInfringements: z.boolean().optional(),
      preventJailbreakAndManipulation: z.boolean().optional(),
    })
    .optional()
    .describe("Safety settings. All are on by default for new agents."),
  knowledgeReferenceId: z
    .string()
    .optional()
    .describe("Reference ID (UUID) of the knowledge store the agent uses as base knowledge"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without executing. Set to false to actually update the AI Agent."),
});

export function registerUpdateAiAgent(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "update_ai_agent",
    "Updates a Cognigy.AI AI Agent's name, instructions, speaking style, safety settings or knowledge. Only the provided fields change. MUTATING: Set dryRun=false to update.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (args) => {
      const { aiAgentId, dryRun, ...fields } = inputSchema.parse(args);
      const changes: Record<string, unknown> = definedOnly(fields);

      if (Object.keys(changes).length === 0) {
        return jsonResult({ error: "Provide at least one field to update" }, true);
      }

      const existing = await client.readAiAgent({ aiAgentId });

      // Merge nested settings so that a partial change keeps the other values
      if (fields.speakingStyle) {
        changes.speakingStyle = { ...existing.speakingStyle, ...definedOnly(fields.speakingStyle) };
      }
      if (fields.safetySettings) {
        changes.safetySettings = { ...existing.safetySettings, ...definedOnly(fields.safetySettings) };
      }

      if (dryRun) {
        const before = existing as unknown as Record<string, unknown>;

        return jsonResult({
          dryRun: true,
          message: "Validation passed. Set dryRun=false to update the AI Agent.",
          aiAgent: { id: existing._id, name: existing.name },
          current: Object.fromEntries(Object.keys(changes).map((key) => [key, before[key]])),
          wouldUpdate: changes,
        });
      }

      await client.updateAiAgent({ aiAgentId, ...changes });

      return jsonResult({ updated: true, aiAgentId, changes });
    }
  );
}
