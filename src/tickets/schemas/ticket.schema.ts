import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { TicketCategory, TicketPriority, TicketSource, TICKET_CATEGORIES, TICKET_PRIORITIES } from '../../common/types';

export type TicketDocument = HydratedDocument<Ticket>;

@Schema({ _id: false })
class TicketSourceSubdoc {
  @Prop({ required: true }) id!: string;
  @Prop({ required: true }) snippet!: string;
  @Prop({ required: true }) score!: number;
}

const TicketSourceSchema = SchemaFactory.createForClass(TicketSourceSubdoc);

@Schema({ timestamps: true })
export class Ticket {
  @Prop({ required: true, unique: true })
  id!: string;

  @Prop({ required: true })
  userId!: string;

  @Prop({ required: true })
  originalText!: string;

  @Prop({ required: true, enum: TICKET_CATEGORIES })
  category!: TicketCategory;

  @Prop({ required: true, enum: TICKET_PRIORITIES })
  priority!: TicketPriority;

  @Prop({ required: true, default: false })
  requiresApproval!: boolean;

  @Prop()
  approvalReason?: string;

  @Prop({ required: true })
  summary!: string;

  @Prop({ type: [String], default: [] })
  nextSteps!: string[];

  @Prop({ type: [TicketSourceSchema], default: [] })
  sources!: TicketSource[];

  @Prop({ required: true })
  runId!: string;
}

export const TicketSchema = SchemaFactory.createForClass(Ticket);
