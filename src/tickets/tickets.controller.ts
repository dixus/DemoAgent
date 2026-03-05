import { Controller, Get, Param } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { TicketsService } from './tickets.service';

@SkipThrottle()
@Controller('tickets')
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Get(':id')
  findById(@Param('id') id: string) {
    return this.ticketsService.findById(id);
  }
}
