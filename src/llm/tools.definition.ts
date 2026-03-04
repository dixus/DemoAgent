import type { ChatCompletionTool } from 'openai/resources/chat/completions';

export const TOOLS: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'classify_intent',
      description: 'Identify the category and confidence of the support request.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          context: {
            type: 'object',
            properties: {
              product: { type: 'string' },
              tier: { type: 'string' },
            },
          },
        },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_priority',
      description: 'Determine urgency and affected scope of the support request.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          context: {
            type: 'object',
            properties: {
              product: { type: 'string' },
              tier: { type: 'string' },
            },
          },
          classification: {
            type: 'object',
            properties: {
              category: { type: 'string' },
              confidence: { type: 'number' },
            },
            required: ['category', 'confidence'],
          },
        },
        required: ['text', 'classification'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'retrieve_sop',
      description: 'Find relevant standard operating procedures for the support request.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          filters: {
            type: 'object',
            properties: {
              category: { type: 'string' },
            },
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'compose_ticket',
      description: 'Assemble the final structured support ticket.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          category: { type: 'string' },
          priority: { type: 'string' },
          affectedUsers: { type: 'number' },
          impact: { type: 'string' },
          summary: { type: 'string' },
          nextSteps: { type: 'array', items: { type: 'string' } },
          sources: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                snippet: { type: 'string' },
              },
              required: ['id', 'snippet'],
            },
          },
          requiresApproval: { type: 'boolean' },
        },
        required: ['title', 'category', 'priority', 'affectedUsers', 'impact', 'summary', 'nextSteps', 'sources'],
      },
    },
  },
];
