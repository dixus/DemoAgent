import { IsString, IsNotEmpty, IsOptional, ValidateNested, IsObject } from 'class-validator';
import { Type } from 'class-transformer';

class TriageContextDto {
  @IsOptional()
  @IsString()
  product?: string;

  @IsOptional()
  @IsString()
  tier?: string;
}

export class TriageRequestDto {
  @IsString()
  @IsNotEmpty()
  userId!: string;

  @IsString()
  @IsNotEmpty()
  text!: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => TriageContextDto)
  context?: TriageContextDto;
}
