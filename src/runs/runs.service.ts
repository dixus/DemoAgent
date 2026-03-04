import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  Run,
  RunDocument,
  RunInput,
  ToolCallProposal,
  SchemaValidationResult,
  PolicyDecision,
  RetrievalResult,
  TokenUsage,
} from './schemas/run.schema';

export interface CreateRunData {
  id: string;
  input: RunInput;
  toolCallProposals: ToolCallProposal[];
  schemaValidationResult: SchemaValidationResult;
  policyDecision: PolicyDecision;
  retrievalResults: RetrievalResult[];
  finalOutput: Record<string, unknown>;
  tokenUsage: TokenUsage | null;
}

@Injectable()
export class RunsService {
  constructor(@InjectModel(Run.name) private readonly model: Model<RunDocument>) {}

  async create(data: CreateRunData): Promise<Run> {
    const doc = new this.model(data);
    return doc.save();
  }

  async findById(id: string): Promise<Run> {
    const doc = await this.model.findOne({ id }).lean().exec();
    if (!doc) throw new NotFoundException(`Run ${id} not found`);
    return doc;
  }
}
