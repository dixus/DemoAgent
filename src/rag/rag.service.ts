import { Injectable } from '@nestjs/common';

export interface SopDoc {
  id: string;
  snippet: string;
  score: number;
}

@Injectable()
export class RagService {
  async retrieve(
    _query: string,
    _topK: number,
  ): Promise<{ docs: SopDoc[] }> {
    // M2 stub — real retrieval added in M3
    return { docs: [] };
  }
}
