import { PolicyGateService } from '../src/guardrails/policy-gate.service';

describe('PolicyGateService — all rule branches', () => {
  let svc: PolicyGateService;

  beforeEach(() => {
    svc = new PolicyGateService();
  });

  it('TC-M5-1a: single-user caps at medium (critical input)', () => {
    const result = svc.apply({ priority: 'critical', affectedUsers: 1, impact: 'service_down', context: {} });
    expect(result.finalPriority).toBe('medium');
    expect(result.requiresApproval).toBe(false);
    expect(result.originalPriority).toBe('critical');
  });

  it('TC-M5-1b: critical + multi-user → high + requiresApproval', () => {
    const result = svc.apply({ priority: 'critical', affectedUsers: 100, impact: 'service_down', context: { tier: 'enterprise' } });
    expect(result.finalPriority).toBe('high');
    expect(result.requiresApproval).toBe(true);
    expect(result.originalPriority).toBe('critical');
  });

  it('TC-M5-1c: high + few users + impact=none → downgraded to medium', () => {
    const result = svc.apply({ priority: 'high', affectedUsers: 3, impact: 'none', context: {} });
    expect(result.finalPriority).toBe('medium');
    expect(result.requiresApproval).toBe(false);
  });

  it('TC-M5-1d: high + impact=service_down → passes through as high', () => {
    const result = svc.apply({ priority: 'high', affectedUsers: 3, impact: 'service_down', context: {} });
    expect(result.finalPriority).toBe('high');
    expect(result.requiresApproval).toBe(false);
  });

  it('TC-M5-1e: medium + multi-user passes unchanged', () => {
    const result = svc.apply({ priority: 'medium', affectedUsers: 5, impact: 'none', context: {} });
    expect(result.finalPriority).toBe('medium');
    expect(result.requiresApproval).toBe(false);
  });

  it('TC-M5-1f: low + single-user → single-user rule fires first (caps at medium)', () => {
    const result = svc.apply({ priority: 'low', affectedUsers: 1, impact: 'none', context: {} });
    expect(result.finalPriority).toBe('medium');
    expect(result.requiresApproval).toBe(false);
  });

  it('TC-M5-1g: GR3 evidence populated for critical proposal', () => {
    const result = svc.apply({ priority: 'critical', affectedUsers: 50, impact: 'degraded', context: { tier: 'pro' } });
    expect(result.evidence).toBeDefined();
    expect(result.evidence?.proposedPriority).toBe('critical');
    expect(result.evidence?.affectedUsers).toBe(50);
    expect(result.evidence?.tier).toBe('pro');
  });
});
