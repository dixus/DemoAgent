import { Injectable, NotImplementedException } from '@nestjs/common';

@Injectable()
export class TicketsService {
  async findById(_id: string): Promise<never> {
    throw new NotImplementedException();
  }
}
