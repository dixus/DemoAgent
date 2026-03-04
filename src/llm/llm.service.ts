import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { TOOLS } from './tools.definition';
import { ToolCallProposal, TokenUsage } from '../runs/schemas/run.schema';
import { RagService } from '../rag/rag.service';

const MAX_ITER = 6;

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
}

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private readonly openai: OpenAI | null;
  private readonly model: string;

  constructor(private readonly config: ConfigService) {
    const apiKey = this.config.get<string>('OPENAI_API_KEY');
    if (!apiKey) {
      this.logger.warn('OPENAI_API_KEY not set — using mock LLM responses');
      this.openai = null;
    } else {
      this.openai = new OpenAI({ apiKey });
    }
    this.model = this.config.get<string>('OPENAI_MODEL', 'gpt-4o');
  }

  async runTriagePipeline(input: TriageInput, ragService: RagService): Promise<PipelineResult> {
    if (!this.openai) {
      return this.mockResult(input);
    }

    const messages: ChatCompletionMessageParam[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: input.text },
    ];

    const toolCallProposals: ToolCallProposal[] = [];
    let finalTicketDraft: TicketDraft | null = null;
    let tokenUsage: TokenUsage | null = null;

    for (let i = 0; i < MAX_ITER; i++) {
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

        const rawLlmOutput = tc.function.arguments;
        toolCallProposals.push({ toolName: tc.function.name, args, rawLlmOutput });

        const result = await this.executeTool(tc.function.name, args, ragService);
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

    return { toolCallProposals, finalTicketDraft, tokenUsage };
  }

  private async executeTool(
    name: string,
    args: Record<string, unknown>,
    ragService: RagService,
  ): Promise<unknown> {
    switch (name) {
      case 'classify_intent':
        return { category: 'other', confidence: 0.5, entities: [] };
      case 'propose_priority':
        return { priority: 'medium', affectedUsers: 1, impact: 'none', rationale: 'default' };
      case 'retrieve_sop':
        return ragService.retrieve(args.query as string, 5);
      case 'compose_ticket':
        return { success: true };
      default:
        return {};
    }
  }

  private mockResult(input: TriageInput): PipelineResult {
    const draft: TicketDraft = {
      title: '[MOCK] Support Request',
      category: 'other',
      priority: 'medium',
      affectedUsers: 1,
      impact: 'none',
      summary: input.text,
      nextSteps: ['Review manually'],
      sources: [],
    };
    return {
      toolCallProposals: [
        { toolName: 'classify_intent', args: { text: input.text }, rawLlmOutput: '...' },
        { toolName: 'propose_priority', args: { text: input.text, classification: { category: 'other', confidence: 0.5 } }, rawLlmOutput: '...' },
        { toolName: 'retrieve_sop', args: { query: 'general' }, rawLlmOutput: '...' },
        { toolName: 'compose_ticket', args: draft as unknown as Record<string, unknown>, rawLlmOutput: '...' },
      ],
      finalTicketDraft: draft,
      tokenUsage: null,
    };
  }
}
