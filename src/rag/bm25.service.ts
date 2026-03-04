import { Injectable } from '@nestjs/common';

export interface Chunk {
  id: string;
  docId: string;
  heading: string;
  text: string;
  wordCount: number;
}

export interface ScoredChunk {
  id: string;
  docId: string;
  snippet: string;
  score: number;
}

const STOPWORDS = new Set([
  'the', 'a', 'an', 'is', 'in', 'of', 'to', 'and', 'or', 'for', 'with', 'that', 'this', 'it', 'was',
]);

const K1 = 1.5;
const B = 0.75;

@Injectable()
export class Bm25Service {
  private chunkMap = new Map<string, Chunk>();
  private invertedIndex = new Map<string, Map<string, number>>();
  private idf = new Map<string, number>();
  private avgLen = 0;

  buildIndex(chunks: Chunk[]): void {
    this.chunkMap = new Map(chunks.map((c) => [c.id, c]));
    this.invertedIndex = new Map();
    this.idf = new Map();

    if (chunks.length === 0) {
      this.avgLen = 0;
      return;
    }

    this.avgLen = chunks.reduce((sum, c) => sum + c.wordCount, 0) / chunks.length;

    for (const chunk of chunks) {
      const terms = this.tokenize(chunk.text);
      const tf = new Map<string, number>();
      for (const term of terms) {
        tf.set(term, (tf.get(term) ?? 0) + 1);
      }
      for (const [term, count] of tf) {
        if (!this.invertedIndex.has(term)) {
          this.invertedIndex.set(term, new Map());
        }
        this.invertedIndex.get(term)!.set(chunk.id, count);
      }
    }

    const N = chunks.length;
    for (const [term, postings] of this.invertedIndex) {
      const df = postings.size;
      this.idf.set(term, Math.log((N - df + 0.5) / (df + 0.5) + 1));
    }
  }

  score(query: string, topK: number): ScoredChunk[] {
    if (this.chunkMap.size === 0) return [];

    const queryTerms = this.tokenize(query);
    const scores = new Map<string, number>();

    for (const term of queryTerms) {
      const idf = this.idf.get(term);
      if (idf === undefined) continue;
      const postings = this.invertedIndex.get(term)!;
      for (const [chunkId, tf] of postings) {
        const chunk = this.chunkMap.get(chunkId)!;
        const denom = tf + K1 * (1 - B + B * (chunk.wordCount / this.avgLen));
        const termScore = idf * (tf * (K1 + 1)) / denom;
        scores.set(chunkId, (scores.get(chunkId) ?? 0) + termScore);
      }
    }

    return [...scores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, topK)
      .map(([id, s]) => {
        const chunk = this.chunkMap.get(id)!;
        return { id, docId: chunk.docId, snippet: chunk.text.slice(0, 250), score: s };
      });
  }

  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .split(/\W+/)
      .filter((t) => t.length > 0 && !STOPWORDS.has(t));
  }
}
