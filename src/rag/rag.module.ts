import { Module } from '@nestjs/common';
import { Bm25Service } from './bm25.service';
import { RagService } from './rag.service';

@Module({
  providers: [Bm25Service, RagService],
  exports: [RagService],
})
export class RagModule {}
