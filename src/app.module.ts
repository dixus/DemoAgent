import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { HealthController } from './health/health.controller';
import { RagModule } from './rag/rag.module';
import { TriageModule } from './triage/triage.module';
import { TicketsModule } from './tickets/tickets.module';
import { RunsModule } from './runs/runs.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (cfg: ConfigService) => ({
        uri: cfg.get<string>('MONGODB_URI', 'mongodb://localhost:27017/support-triage'),
      }),
      inject: [ConfigService],
    }),
    RagModule,
    TriageModule,
    TicketsModule,
    RunsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
