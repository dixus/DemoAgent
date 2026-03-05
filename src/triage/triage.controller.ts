import { Controller, Post, Body, HttpCode } from '@nestjs/common';
import { TriageService } from './triage.service';
import { TriageRequestDto } from './dto/triage-request.dto';

@Controller('triage')
export class TriageController {
  constructor(private readonly triageService: TriageService) {}

  @Post()
  @HttpCode(200)
  triage(@Body() dto: TriageRequestDto) {
    return this.triageService.triage(dto);
  }
}
