import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type RunDocument = HydratedDocument<Run>;

export interface RunInput {
  userId: string;
  text: string;
  context?: Record<string, string>;
}

export interface ToolCallProposal {
  toolName: string;
  args: Record<string, unknown>;
  rawLlmOutput: string;
}

export interface SchemaValidationResult {
  valid: boolean;
  errors?: string[];
}

export interface PolicyDecision {
  originalPriority: string;
  finalPriority: string;
  requiresApproval: boolean;
  reason: string;
  evidence?: Record<string, unknown>;
}

export interface RetrievalResult {
  query: string;
  chunks: Array<{ id: string; score: number; snippet: string }>;
}

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

@Schema({ timestamps: true })
export class Run {
  @Prop({ required: true, unique: true })
  id!: string;

  @Prop({ type: Object, required: true })
  input!: RunInput;

  @Prop({ type: [Object], default: [] })
  toolCallProposals!: ToolCallProposal[];

  @Prop({ type: Object, required: true })
  schemaValidationResult!: SchemaValidationResult;

  @Prop({ type: Object, required: true })
  policyDecision!: PolicyDecision;

  @Prop({ type: [Object], default: [] })
  retrievalResults!: RetrievalResult[];

  @Prop({ type: Object, required: true })
  finalOutput!: Record<string, unknown>;

  @Prop({ type: Object, default: null })
  tokenUsage!: TokenUsage | null;
}

export const RunSchema = SchemaFactory.createForClass(Run);
