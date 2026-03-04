import { TicketCategory, TicketPriority, TicketSource } from '../../common/types';

export type { TicketSource };

export interface TicketDto {
  id: string;
  category: TicketCategory;
  priority: TicketPriority;
  requiresApproval: boolean;
  approvalReason?: string;
  evidence?: Record<string, unknown>;
  summary: string;
  nextSteps: string[];
  sources: TicketSource[];
}

export interface TriageResponseDto {
  runId: string;
  ticket: TicketDto;
}

export interface NeedClarificationDto {
  status: 'need_clarification';
  question: string;
}
