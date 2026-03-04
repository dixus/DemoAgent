import { Injectable, NotImplementedException } from '@nestjs/common';
import { TriageRequestDto } from './dto/triage-request.dto';

@Injectable()
export class TriageService {
  async triage(_dto: TriageRequestDto): Promise<never> {
    throw new NotImplementedException();
  }
}
