/**
 * create_knowledge_source tool
 * Creates a new knowledge source in a knowledge store.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { jsonResult } from "./helpers.js";

const inputSchema = z.object({
  knowledgeStoreId: z
    .string()
    .describe("The knowledge store ID to create the source in"),
  name: z
    .string()
    .describe("Name for the knowledge source"),
  description: z
    .string()
    .optional()
    .describe("Description of the source content"),
  type: z
    .enum(["manual", "url"])
    .default("manual")
    .describe("Source type: 'manual' for text input, 'url' for web page"),
  url: z
    .string()
    .optional()
    .describe("URL to ingest (required if type is 'url')"),
  text: z
    .string()
    .optional()
    .describe("Text content for type 'manual'. Stored as the source's first chunk; add more with create_knowledge_chunk."),
  tags: z
    .array(z.string())
    .optional()
    .describe("Tags to attach to the source, usable as search filters"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without creating. Set to false to actually create."),
});

export function registerCreateKnowledgeSource(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "create_knowledge_source",
    "Creates a new Cognigy.AI knowledge source for RAG content ingestion. Sources can be a web page (scraped, chunked and embedded in the background) or manual text. MUTATING: Set dryRun=false to create.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async (args) => {
      const { knowledgeStoreId, name, description, type, url, text, tags, dryRun } = inputSchema.parse(args);

      if (type === "url" && !url) {
        return jsonResult({ error: "url is required when type is 'url'" }, true);
      }
      if (type === "url" && text) {
        return jsonResult({ error: "text is only supported when type is 'manual'" }, true);
      }

      if (dryRun) {
        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  dryRun: true,
                  message: "Validation passed. Set dryRun=false to create the knowledge source.",
                  wouldCreate: {
                    knowledgeStoreId,
                    name,
                    type,
                    hasUrl: !!url,
                    hasText: !!text,
                    tags,
                  },
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const { knowledgeSource, taskData } = await client.createKnowledgeSource({
        knowledgeStoreId,
        name,
        description,
        type,
        ...(url ? { url } : {}),
        ...(tags ? { metaData: { tags } } : {}),
      } as Parameters<typeof client.createKnowledgeSource>[0]);

      // URL sources are ingested by a task; the source itself appears once it is done
      if (!knowledgeSource) {
        return jsonResult({
          started: true,
          taskId: taskData?._id,
          status: taskData?.status,
          note: "The page is being ingested. Check get_task, then list_knowledge_sources.",
        });
      }

      const source = {
        _id: knowledgeSource._id,
        referenceId: knowledgeSource.referenceId,
        name: knowledgeSource.name,
        type: knowledgeSource.type,
        status: knowledgeSource.status,
      };

      if (text) {
        try {
          await client.createKnowledgeChunk({
            knowledgeStoreId,
            sourceId: knowledgeSource._id,
            text,
            order: 1,
          });
        } catch (error) {
          return jsonResult(
            {
              created: true,
              source,
              textAdded: false,
              error: `The source was created, but its text could not be added: ${error instanceof Error ? error.message : String(error)}`,
            },
            true
          );
        }
      }

      return jsonResult({ created: true, source, ...(text ? { textAdded: true } : {}) });
    }
  );
}
