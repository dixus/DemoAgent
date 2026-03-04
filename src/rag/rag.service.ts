import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { Bm25Service, Chunk, ScoredChunk } from './bm25.service';

@Injectable()
export class RagService implements OnModuleInit {
  private readonly logger = new Logger(RagService.name);

  constructor(private readonly bm25: Bm25Service) {}

  async onModuleInit(): Promise<void> {
    const dir = path.join(process.cwd(), 'data', 'sop');
    let files: string[];
    try {
      const entries = await fs.promises.readdir(dir);
      files = entries.filter((f) => f.endsWith('.md'));
    } catch {
      this.logger.warn(`RAG: data/sop/ directory not found — serving empty index`);
      this.bm25.buildIndex([]);
      return;
    }

    if (files.length === 0) {
      this.logger.warn('RAG: no .md files in data/sop/ — serving empty index');
      this.bm25.buildIndex([]);
      return;
    }

    const chunkGroups = await Promise.all(
      files.map(async (file) => {
        const docId = file.replace(/\.md$/, '');
        const content = await fs.promises.readFile(path.join(dir, file), 'utf-8');
        return this.chunkDocument(docId, content);
      }),
    );
    const allChunks = chunkGroups.flat();

    this.bm25.buildIndex(allChunks);
    this.logger.log(`RAG: indexed ${allChunks.length} chunks from ${files.length} documents`);
  }

  async retrieve(query: string, topK = 5): Promise<{ docs: ScoredChunk[]; maxScore: number }> {
    const docs = this.bm25.score(query, topK);
    return { docs, maxScore: docs[0]?.score ?? 0 };
  }

  private chunkDocument(docId: string, content: string): Chunk[] {
    const chunks: Chunk[] = [];
    const sections = content.split(/\n## /);

    for (const section of sections) {
      if (!section.trim()) continue;
      const lines = section.split('\n');
      const heading = lines[0].replace(/^#+ /, '').trim();
      if (!heading) continue;
      const body = lines.slice(1).join('\n').trim();
      if (!body) continue;

      const headingSlug = heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '');
      const wordCount = body.split(/\s+/).filter(Boolean).length;

      if (wordCount <= 600) {
        chunks.push({
          id: `${docId}/${headingSlug}/0`,
          docId,
          heading,
          text: body,
          wordCount,
        });
      } else {
        const paragraphs = body.split(/\n\n+/).filter((p) => p.trim());
        paragraphs.forEach((para, idx) => {
          const pWords = para.split(/\s+/).filter(Boolean).length;
          chunks.push({
            id: `${docId}/${headingSlug}/${idx}`,
            docId,
            heading,
            text: para.trim(),
            wordCount: pWords,
          });
        });
      }
    }

    return chunks;
  }
}
