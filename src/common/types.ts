export type TicketCategory = 'login' | 'billing' | 'bug' | 'other';
export type TicketPriority = 'low' | 'medium' | 'high' | 'critical';

export const TICKET_CATEGORIES: TicketCategory[] = ['login', 'billing', 'bug', 'other'];
export const TICKET_PRIORITIES: TicketPriority[] = ['low', 'medium', 'high', 'critical'];

export interface TicketSource {
  id: string;
  snippet: string;
  score: number;
}
