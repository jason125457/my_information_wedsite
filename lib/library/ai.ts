import { z } from "zod";

import type { AIModelConfig } from "@/lib/ai/config";
import type { StructuredAIProvider } from "@/lib/ai/provider";
import { libraryFormats, libraryTopics, type LibraryPlatform } from "@/lib/library/taxonomy";
import { collectInstructions } from "@/prompts/collect";

export const collectionSummarySchema = z.object({
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().min(1).max(1_200),
  key_points: z.array(z.string().trim().min(1).max(300)).max(5),
  comment_highlights: z.array(z.string().trim().min(1).max(300)).max(5),
  why_saved: z.string().trim().min(1).max(300),
  topic: z.enum(libraryTopics),
  format: z.enum(libraryFormats),
  tags: z.array(z.string().trim().min(1).max(30)).max(5),
  is_tool: z.boolean(),
  // Empty string, not null, for non-tools: keeps the Gemini response schema simple.
  tool_name: z.string().trim().max(200),
});

export const collectionSummaryBatchSchema = z.object({
  items: z.array(collectionSummarySchema.extend({ index: z.number().int().min(0) })),
});

export type CollectionSummary = z.infer<typeof collectionSummarySchema>;

export interface CollectionSummaryInput {
  url: string;
  platform: LibraryPlatform;
  pageTitle: string | null;
  pageDescription: string | null;
  siteName: string | null;
  userNote: string | null;
  text: string | null;
  commentsText: string | null;
}

/** Summarizes a batch of saved links in one Gemini request (GEMINI_MODEL_QUALITY). */
export class LibraryAIEditor {
  constructor(
    private readonly provider: StructuredAIProvider,
    private readonly models: AIModelConfig,
  ) {}

  async summarizeMany(inputs: CollectionSummaryInput[]): Promise<Array<CollectionSummary | null>> {
    const output = await this.provider.generate({
      model: this.models.quality,
      schemaName: "collection_summary_batch",
      schema: collectionSummaryBatchSchema,
      instructions: collectInstructions,
      input: JSON.stringify({
        items: inputs.map((input, index) => ({
          index,
          url: input.url,
          platform: input.platform,
          page_title: input.pageTitle,
          page_description: input.pageDescription,
          site_name: input.siteName,
          user_note: input.userNote,
          text: input.text,
          comments_text: input.commentsText,
        })),
      }),
      maxOutputTokens: 1_600 * inputs.length + 500,
    });

    const aligned: Array<CollectionSummary | null> = inputs.map(() => null);
    for (const { index, ...summary } of output.items) {
      if (index < inputs.length && aligned[index] === null) aligned[index] = summary;
    }
    return aligned;
  }
}
