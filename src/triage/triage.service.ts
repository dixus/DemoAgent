import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { nanoid } from 'nanoid';
import { LlmService } from '../llm/llm.service';
import { TicketsService } from '../tickets/tickets.service';
import { RunsService } from '../runs/runs.service';
import { PolicyGateService } from '../guardrails/policy-gate.service';
import { TriageRequestDto } from './dto/triage-request.dto';
import { TriageResponseDto, NeedClarificationDto } from './dto/triage-response.dto';
import { TicketCategory, TicketPriority } from '../common/types';

const CLARIFYING_QUESTION =
  'Could you describe which system or feature is affected and how many users are impacted?';

@Injectable()
export class TriageService {
  private readonly ragThreshold: number;
  private readonly intentThreshold: number;

  constructor(
    private readonly llmService: LlmService,
    private readonly ticketsService: TicketsService,
    private readonly runsService: RunsService,
    private readonly policyGate: PolicyGateService,
    private readonly config: ConfigService,
  ) {
    this.ragThreshold = parseFloat(this.config.get<string>('RAG_CONFIDENCE_THRESHOLD', '0.15'));
    this.intentThreshold = parseFloat(this.config.get<string>('INTENT_CONFIDENCE_THRESHOLD', '0.6'));
  }

  async triage(dto: TriageRequestDto): Promise<TriageResponseDto | NeedClarificationDto> {
    const runId = `run_${nanoid()}`;

    const result = await this.llmService.runTriagePipeline({
      userId: dto.userId,
      text: dto.text,
      context: dto.context as Record<string, string> | undefined,
    });

    if (result.needClarification) {
      return { status: 'need_clarification', question: result.needClarification };
    }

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

    const policyDecision = this.policyGate.apply({
      priority: draft.priority,
      affectedUsers: draft.affectedUsers,
      impact: draft.impact,
      context: (dto.context as { tier?: string }) ?? {},
    });

    draft.priority = policyDecision.finalPriority;
    draft.requiresApproval = policyDecision.requiresApproval;

    const ragMaxScore = result.retrievalResults
      .flatMap((r) => r.chunks.map((c) => c.score))
      .reduce((max, s) => (s > max ? s : max), 0);

    const escalate =
      ragMaxScore < this.ragThreshold ||
      result.classificationConfidence < this.intentThreshold;

    if (escalate && !result.finalTicketDraft) {
      return { status: 'need_clarification', question: CLARIFYING_QUESTION };
    }

    let approvalReason: string | undefined;
    if (escalate) {
      draft.requiresApproval = true;
      approvalReason = 'Low retrieval confidence or low intent confidence';
    }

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
        ...(approvalReason !== undefined && { approvalReason }),
        ...(policyDecision.evidence !== undefined && { evidence: policyDecision.evidence }),
        summary: ticket.summary,
        nextSteps: ticket.nextSteps,
        sources: ticket.sources,
      },
    };

    await this.runsService.create({
      id: runId,
      input: { userId: dto.userId, text: dto.text, context: dto.context as Record<string, string> | undefined },
      toolCallProposals: result.toolCallProposals,
      schemaValidationResult: result.schemaValidationResult,
      policyDecision,
      retrievalResults: result.retrievalResults,
      finalOutput: responsePayload as unknown as Record<string, unknown>,
      tokenUsage: result.tokenUsage,
    });

    return responsePayload;
  }
}
