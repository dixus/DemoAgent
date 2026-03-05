import { Controller, Get, Param } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { RunsService } from './runs.service';

@SkipThrottle()
@Controller('runs')
export class RunsController {
  constructor(private readonly runsService: RunsService) {}

  @Get(':id')
  findById(@Param('id') id: string) {
    return this.runsService.findById(id);
  }
}
