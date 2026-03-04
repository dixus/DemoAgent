import { Module } from '@nestjs/common';
import { GuardrailsModule } from '../guardrails/guardrails.module';
import { RagModule } from '../rag/rag.module';
import { LlmService } from './llm.service';

@Module({
  imports: [GuardrailsModule, RagModule],
  providers: [LlmService],
  exports: [LlmService],
})
export class LlmModule {}
