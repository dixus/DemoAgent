import { Injectable } from '@nestjs/common';
import { z } from 'zod';

const classifyIntentSchema = z.object({
  text: z.string().min(1),
  context: z.object({ product: z.string().optional(), tier: z.string().optional() }).optional(),
});

const proposePrioritySchema = z.object({
  text: z.string().min(1),
  context: z.object({ product: z.string().optional(), tier: z.string().optional() }).optional(),
  classification: z.object({ category: z.string(), confidence: z.number() }).optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  affectedUsers: z.number().int().min(1).optional(),
  impact: z.enum(['none', 'degraded', 'service_down']).optional(),
  rationale: z.string().optional(),
});

const retrieveSopSchema = z.object({
  query: z.string().min(1),
  filters: z.object({ category: z.string().optional() }).optional(),
});

const composeTicketSchema = z.object({
  title: z.string().min(5).max(200),
  category: z.enum(['login', 'billing', 'bug', 'other']),
  priority: z.enum(['low', 'medium', 'high', 'critical']),
  affectedUsers: z.number().int().min(1),
  impact: z.enum(['none', 'degraded', 'service_down']),
  summary: z.string().min(10),
  nextSteps: z.array(z.string()).min(1),
  sources: z.array(z.object({ id: z.string(), snippet: z.string() })),
  requiresApproval: z.boolean().optional(),
});

const SCHEMAS: Record<string, z.ZodTypeAny> = {
  classify_intent: classifyIntentSchema,
  propose_priority: proposePrioritySchema,
  retrieve_sop: retrieveSopSchema,
  compose_ticket: composeTicketSchema,
};

@Injectable()
export class SchemaValidationService {
  validate(toolName: string, args: unknown): { valid: boolean; errors: string[] } {
    const schema = SCHEMAS[toolName];
    if (!schema) {
      return { valid: true, errors: [] };
    }

    const result = schema.safeParse(args);
    if (result.success) {
      return { valid: true, errors: [] };
    }

    const errors = result.error.issues.map(
      (issue) => `${issue.path.join('.') || toolName}: ${issue.message}`,
    );
    return { valid: false, errors };
  }
}
