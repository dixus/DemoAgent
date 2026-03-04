import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { nanoid } from 'nanoid';
import { Ticket, TicketDocument } from './schemas/ticket.schema';
import { TicketCategory, TicketPriority, TicketSource } from '../common/types';

export interface CreateTicketData {
  userId: string;
  originalText: string;
  category: TicketCategory;
  priority: TicketPriority;
  requiresApproval: boolean;
  summary: string;
  nextSteps: string[];
  sources: TicketSource[];
  runId: string;
}

@Injectable()
export class TicketsService {
  constructor(@InjectModel(Ticket.name) private readonly model: Model<TicketDocument>) {}

  async create(data: CreateTicketData): Promise<Ticket> {
    const doc = new this.model({ ...data, id: `tck_${nanoid()}` });
    return doc.save();
  }

  async findById(id: string): Promise<Ticket> {
    const doc = await this.model.findOne({ id }).lean().exec();
    if (!doc) throw new NotFoundException(`Ticket ${id} not found`);
    return doc;
  }
}
