import { Injectable, NotImplementedException } from '@nestjs/common';

@Injectable()
export class RunsService {
  async findById(_id: string): Promise<never> {
    throw new NotImplementedException();
  }
}
