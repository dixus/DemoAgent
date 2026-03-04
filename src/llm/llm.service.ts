import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { TOOLS } from './tools.definition';
import { ToolCallProposal, TokenUsage, RetrievalResult, SchemaValidationResult } from '../runs/schemas/run.schema';
import { RagService } from '../rag/rag.service';
import { SchemaValidationService } from '../guardrails/schema-validation.service';

const MAX_ITER = 6;
const DEFAULT_CONFIDENCE = 0.5;

const SYSTEM_PROMPT = `You are a support triage agent. Analyze the user's support request and call the tools in this order:
1. classify_intent — identify category and confidence
2. propose_priority — determine urgency and affected scope
3. retrieve_sop — find relevant SOPs (use the category as query)
4. compose_ticket — assemble the final structured ticket

Call tools sequentially. Do not produce any free-form text — only tool calls.`;

export interface TriageInput {
  userId: string;
  text: string;
  context?: Record<string, string>;
}

export interface TicketDraft {
  title: string;
  category: string;
  priority: string;
  affectedUsers: number;
  impact: string;
  summary: string;
  nextSteps: string[];
  sources: Array<{ id: string; snippet: string }>;
  requiresApproval?: boolean;
}

export interface PipelineResult {
  toolCallProposals: ToolCallProposal[];
  finalTicketDraft: TicketDraft | null;
  tokenUsage: TokenUsage | null;
  retrievalResults: RetrievalResult[];
  schemaValidationResult: SchemaValidationResult;
  classificationConfidence: number;
  needClarification?: string;
}

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private readonly openai: OpenAI | null;
  private readonly model: string;

  constructor(
    private readonly config: ConfigService,
    private readonly ragService: RagService,
    private readonly schemaValidation: SchemaValidationService,
  ) {
    const apiKey = this.config.get<string>('OPENAI_API_KEY');
    if (!apiKey) {
      this.logger.warn('OPENAI_API_KEY not set — using mock LLM responses');
      this.openai = null;
    } else {
      this.openai = new OpenAI({ apiKey });
    }
    this.model = this.config.get<string>('OPENAI_MODEL', 'gpt-4o');
  }

  async runTriagePipeline(input: TriageInput): Promise<PipelineResult> {
    if (!this.openai) {
      return this.mockResult(input);
    }

    const messages: ChatCompletionMessageParam[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: input.text },
    ];

    const toolCallProposals: ToolCallProposal[] = [];
    const retrievalResults: RetrievalResult[] = [];
    let finalTicketDraft: TicketDraft | null = null;
    let tokenUsage: TokenUsage | null = null;
    let schemaValidationResult: SchemaValidationResult = { valid: true };
    let classificationConfidence = DEFAULT_CONFIDENCE;
    const retriedTools = new Set<string>();
    let needClarification: string | undefined;

    outer: for (let i = 0; i < MAX_ITER; i++) {
      const response = await this.openai.chat.completions.create({
        model: this.model,
        messages,
        tools: TOOLS,
        tool_choice: 'auto',
      });

      if (response.usage) {
        if (!tokenUsage) {
          tokenUsage = {
            promptTokens: response.usage.prompt_tokens,
            completionTokens: response.usage.completion_tokens,
            totalTokens: response.usage.total_tokens,
          };
        } else {
          tokenUsage.promptTokens += response.usage.prompt_tokens;
          tokenUsage.completionTokens += response.usage.completion_tokens;
          tokenUsage.totalTokens += response.usage.total_tokens;
        }
      }

      const choice = response.choices[0];
      messages.push(choice.message);

      if (choice.finish_reason === 'stop' || !choice.message.tool_calls?.length) {
        break;
      }

      let composeTicketCalled = false;

      for (const tc of choice.message.tool_calls) {
        if (tc.type !== 'function') continue;

        let args: Record<string, unknown>;
        try {
          args = JSON.parse(tc.function.arguments) as Record<string, unknown>;
        } catch {
          this.logger.error(`Failed to parse tool args for ${tc.function.name}: ${tc.function.arguments}`);
          messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify({ error: 'invalid args' }) });
          continue;
        }

        const validation = this.schemaValidation.validate(tc.function.name, args);
        if (!validation.valid) {
          if (schemaValidationResult.valid) {
            schemaValidationResult = { valid: false, errors: validation.errors };
          }
          if (!retriedTools.has(tc.function.name)) {
            retriedTools.add(tc.function.name);
            messages.push({
              role: 'tool',
              tool_call_id: tc.id,
              content: JSON.stringify({ error: `Tool call validation failed for ${tc.function.name}: ${validation.errors.join(', ')}. Please correct the arguments and call the tool again.` }),
            });
          } else {
            needClarification = 'Could you provide more details about your request?';
            break outer;
          }
          continue;
        }

        if (!schemaValidationResult.valid) {
          schemaValidationResult = { valid: true };
        }

        const rawLlmOutput = tc.function.arguments;
        toolCallProposals.push({ toolName: tc.function.name, args, rawLlmOutput });

        const result = await this.executeTool(tc.function.name, args);

        if (tc.function.name === 'classify_intent') {
          const r = result as { category: string; confidence: number };
          classificationConfidence = r.confidence ?? DEFAULT_CONFIDENCE;
        }
        if (tc.function.name === 'retrieve_sop') {
          const sopResult = result as { docs: Array<{ id: string; score: number; snippet: string }> };
          retrievalResults.push({
            query: args.query as string,
            chunks: sopResult.docs.map((d) => ({ id: d.id, score: d.score, snippet: d.snippet })),
          });
        }
        if (tc.function.name === 'compose_ticket') {
          finalTicketDraft = args as unknown as TicketDraft;
          composeTicketCalled = true;
        }

        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(result),
        });
      }

      if (composeTicketCalled) break;
    }

    return { toolCallProposals, finalTicketDraft, tokenUsage, retrievalResults, schemaValidationResult, classificationConfidence, needClarification };
  }

  private async executeTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    switch (name) {
      case 'classify_intent':
        return { category: 'other', confidence: DEFAULT_CONFIDENCE, entities: [] };
      case 'propose_priority':
        return { priority: 'medium', affectedUsers: 1, impact: 'none', rationale: 'default' };
      case 'retrieve_sop': {
        const { docs } = await this.ragService.retrieve(args.query as string, 5);
        return { docs };
      }
      case 'compose_ticket':
        return { success: true };
      default:
        return {};
    }
  }

  private async mockResult(input: TriageInput): Promise<PipelineResult> {
    const { docs } = await this.ragService.retrieve(input.text, 5);
    const draft: TicketDraft = {
      title: '[MOCK] Support Request',
      category: 'other',
      priority: 'medium',
      affectedUsers: 1,
      impact: 'none',
      summary: input.text,
      nextSteps: ['Review manually'],
      sources: docs.map((d) => ({ id: d.id, snippet: d.snippet })),
    };
    return {
      toolCallProposals: [
        { toolName: 'classify_intent', args: { text: input.text }, rawLlmOutput: '...' },
        { toolName: 'propose_priority', args: { text: input.text, classification: { category: 'other', confidence: DEFAULT_CONFIDENCE } }, rawLlmOutput: '...' },
        { toolName: 'retrieve_sop', args: { query: input.text }, rawLlmOutput: '...' },
        { toolName: 'compose_ticket', args: draft as unknown as Record<string, unknown>, rawLlmOutput: '...' },
      ],
      finalTicketDraft: draft,
      tokenUsage: null,
      retrievalResults: [
        { query: input.text, chunks: docs.map((d) => ({ id: d.id, score: d.score, snippet: d.snippet })) },
      ],
      schemaValidationResult: { valid: true },
      classificationConfidence: DEFAULT_CONFIDENCE,
    };
  }
}
