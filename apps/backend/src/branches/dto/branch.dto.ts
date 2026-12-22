import { ApiProperty } from '@nestjs/swagger';
import * as Schema from '@repo/schema';

export class CreateBranchDto implements Schema.CreateBranchDTO {
  @ApiProperty({ example: 'Riverside Supported Living' })
  name!: string;

  @ApiProperty({ example: 'BR-001', required: false })
  code?: string;

  @ApiProperty({ example: '12 Riverside Way', required: false })
  addressLine1?: string;

  @ApiProperty({ example: 'Unit 4', required: false })
  addressLine2?: string;

  @ApiProperty({ example: 'Manchester', required: false })
  city?: string;

  @ApiProperty({ example: 'M1 2AB', required: false })
  postcode?: string;

  @ApiProperty({
    example: 'SupportedLiving',
    enum: [
      'SupportedLiving',
      'ResidentialCare',
      'NursingCare',
      'DualRegistered',
    ],
    required: false,
  })
  careSetting?: Schema.CareSettingDTO | null;

  @ApiProperty({ example: 53.4808, required: false })
  latitude?: number | null;

  @ApiProperty({ example: -2.2426, required: false })
  longitude?: number | null;

  @ApiProperty({ example: 150, required: false })
  geofenceRadiusMeters?: number | null;

  @ApiProperty({
    example: 'Active',
    enum: ['Active', 'Inactive'],
    required: false,
  })
  status?: string;
}

export class UpdateBranchDto implements Schema.UpdateBranchDTO {
  @ApiProperty({ example: 'Riverside Supported Living North', required: false })
  name?: string;

  @ApiProperty({ example: 'BR-001A', required: false })
  code?: string;

  @ApiProperty({ example: '12 Riverside Way', required: false })
  addressLine1?: string;

  @ApiProperty({ example: 'Unit 4', required: false })
  addressLine2?: string;

  @ApiProperty({ example: 'Manchester', required: false })
  city?: string;

  @ApiProperty({ example: 'M1 2AB', required: false })
  postcode?: string;

  @ApiProperty({
    example: 'DualRegistered',
    enum: [
      'SupportedLiving',
      'ResidentialCare',
      'NursingCare',
      'DualRegistered',
    ],
    required: false,
  })
  careSetting?: Schema.CareSettingDTO | null;

  @ApiProperty({ example: 53.4808, required: false })
  latitude?: number | null;

  @ApiProperty({ example: -2.2426, required: false })
  longitude?: number | null;

  @ApiProperty({ example: 150, required: false })
  geofenceRadiusMeters?: number | null;

  @ApiProperty({
    example: 'Inactive',
    enum: ['Active', 'Inactive'],
    required: false,
  })
  status?: string;
}
