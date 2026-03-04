import { Module } from '@nestjs/common';
import { TriageController } from './triage.controller';
import { TriageService } from './triage.service';
import { LlmModule } from '../llm/llm.module';
import { RagModule } from '../rag/rag.module';
import { TicketsModule } from '../tickets/tickets.module';
import { RunsModule } from '../runs/runs.module';

@Module({
  imports: [LlmModule, RagModule, TicketsModule, RunsModule],
  controllers: [TriageController],
  providers: [TriageService],
  exports: [TriageService],
})
export class TriageModule {}
