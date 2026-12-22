import { IsOptional, Matches } from 'class-validator';

/** Up to five framework slugs or ids, comma-separated. */
export class WatchlistComplianceQueryDto {
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{1,64}(,[A-Za-z0-9_-]{1,64}){0,4}$/, {
    message:
      'frameworks must be up to five comma-separated framework slugs or ids',
  })
  frameworks?: string;
}
