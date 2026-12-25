/**
 * list_ai_agent_templates tool
 * Lists AI Agent templates that can be hired.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { jsonResult } from "./helpers.js";

const inputSchema = z.object({
});

export function registerListAiAgentTemplates(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "list_ai_agent_templates",
    "Lists the ready-made Cognigy.AI AI Agent templates. Use the returned templateId with hire_ai_agent.",
    inputSchema.shape,
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (args) => {
      inputSchema.parse(args);
      const { templates } = await client.getAiAgentHiringTemplates({});

      return jsonResult({
        total: templates.length,
        templates: templates.map((template) => ({
          templateId: template.templateId,
          name: template.aiAgentName,
          description: template.aiAgentDescription,
        })),
      });
    }
  );
}
