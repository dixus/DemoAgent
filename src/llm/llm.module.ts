import { Module } from '@nestjs/common';
import { RagModule } from '../rag/rag.module';
import { LlmService } from './llm.service';

@Module({
  imports: [RagModule],
  providers: [LlmService],
  exports: [LlmService],
})
export class LlmModule {}
