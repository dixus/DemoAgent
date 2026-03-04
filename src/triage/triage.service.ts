import { Injectable } from '@nestjs/common';
import { nanoid } from 'nanoid';
import { LlmService } from '../llm/llm.service';
import { RagService } from '../rag/rag.service';
import { TicketsService } from '../tickets/tickets.service';
import { RunsService } from '../runs/runs.service';
import { TriageRequestDto } from './dto/triage-request.dto';
import { TriageResponseDto } from './dto/triage-response.dto';
import { TicketCategory, TicketPriority } from '../common/types';

@Injectable()
export class TriageService {
  constructor(
    private readonly llmService: LlmService,
    private readonly ragService: RagService,
    private readonly ticketsService: TicketsService,
    private readonly runsService: RunsService,
  ) {}

  async triage(dto: TriageRequestDto): Promise<TriageResponseDto> {
    const runId = `run_${nanoid()}`;

    const result = await this.llmService.runTriagePipeline(
      { userId: dto.userId, text: dto.text, context: dto.context as Record<string, string> | undefined },
      this.ragService,
    );

    const draft = result.finalTicketDraft ?? {
      title: 'Support Request',
      category: 'other',
      priority: 'medium',
      affectedUsers: 1,
      impact: 'none',
      summary: dto.text,
      nextSteps: [],
      sources: [],
    };

    const ticket = await this.ticketsService.create({
      userId: dto.userId,
      originalText: dto.text,
      category: draft.category as TicketCategory,
      priority: draft.priority as TicketPriority,
      requiresApproval: draft.requiresApproval ?? false,
      summary: draft.summary,
      nextSteps: draft.nextSteps,
      sources: draft.sources.map((s) => ({ id: s.id, snippet: s.snippet, score: 0 })),
      runId,
    });

    const responsePayload: TriageResponseDto = {
      runId,
      ticket: {
        id: ticket.id,
        category: ticket.category,
        priority: ticket.priority,
        requiresApproval: ticket.requiresApproval,
        summary: ticket.summary,
        nextSteps: ticket.nextSteps,
        sources: ticket.sources,
      },
    };

    await this.runsService.create({
      id: runId,
      input: { userId: dto.userId, text: dto.text, context: dto.context as Record<string, string> | undefined },
      toolCallProposals: result.toolCallProposals,
      schemaValidationResult: { valid: true },
      policyDecision: {
        originalPriority: draft.priority,
        finalPriority: draft.priority,
        requiresApproval: draft.requiresApproval ?? false,
        reason: 'placeholder',
      },
      retrievalResults: [],
      finalOutput: responsePayload as unknown as Record<string, unknown>,
      tokenUsage: result.tokenUsage,
    });

    return responsePayload;
  }
}
