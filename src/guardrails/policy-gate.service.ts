import { Injectable } from '@nestjs/common';
import { PolicyDecision } from '../runs/schemas/run.schema';

interface PolicyInput {
  priority: string;
  affectedUsers: number;
  impact: string;
  context: { tier?: string };
}

@Injectable()
export class PolicyGateService {
  apply(input: PolicyInput): PolicyDecision {
    const { priority, affectedUsers, impact, context } = input;
    const originalPriority = priority;

    if (affectedUsers === 1) {
      return {
        originalPriority,
        finalPriority: 'medium',
        requiresApproval: false,
        reason: 'Single user — capped at medium',
      };
    }

    if (priority === 'critical') {
      return {
        originalPriority,
        finalPriority: 'high',
        requiresApproval: true,
        reason: 'Critical priority requires human approval before escalation',
        evidence: {
          proposedPriority: 'critical',
          affectedUsers,
          impact,
          tier: context.tier,
        },
      };
    }

    if (priority === 'high' && affectedUsers < 10 && impact !== 'service_down') {
      return {
        originalPriority,
        finalPriority: 'medium',
        requiresApproval: false,
        reason: 'High priority downgraded: few affected users and impact is not service_down',
      };
    }

    return {
      originalPriority,
      finalPriority: priority,
      requiresApproval: false,
      reason: 'No policy override required',
    };
  }
}
