// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PagePermissionRole } from '../../common/helpers/types/permission';

export class PagePermissionPageDto {
  @IsString()
  @IsNotEmpty()
  pageId: string;
}

export class AddPagePermissionsDto extends PagePermissionPageDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  userIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  groupIds?: string[];

  /** LT4: Rollenschlüssel ('owner', 'admin', 'member', UUID) oder '*' für alle im Bereich. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  roleKeys?: string[];

  @IsEnum(PagePermissionRole)
  role: PagePermissionRole;
}

export class PagePermissionTargetDto extends PagePermissionPageDto {
  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsUUID()
  groupId?: string;

  /** LT4: Rollenschlüssel oder '*' (alle im Bereich). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  roleKey?: string;
}

export class UpdatePagePermissionRoleDto extends PagePermissionTargetDto {
  @IsEnum(PagePermissionRole)
  role: PagePermissionRole;
}

export class PageGuestAccessDto extends PagePermissionPageDto {
  @IsBoolean()
  enabled: boolean;
}
