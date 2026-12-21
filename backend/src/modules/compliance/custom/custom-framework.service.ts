import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ComplianceService } from '../compliance.service';
import {
  MAX_CUSTOM_FRAMEWORKS,
  toEngineRules,
  type CustomFrameworkInput,
  type PreviewInput,
} from './custom-framework.schema';

const SELECT = { id: true, slug: true, name: true, defaultRules: true };

const asCustom = <T>(framework: T) => ({ ...framework, isCustom: true });

/**
 * User-built frameworks: rows in the same Framework table as the built-ins,
 * assembled from the existing rule plugins and evaluated by the same engine
 * (so they get audits, caching and explanations for free). Private to
 * their owner.
 */
@Injectable()
export class CustomFrameworkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly compliance: ComplianceService,
  ) {}

  async list(userId: string) {
    const frameworks = await this.prisma.framework.findMany({
      where: { ownerId: userId },
      select: SELECT,
      orderBy: { createdAt: 'asc' },
    });
    return frameworks.map(asCustom);
  }

  async create(userId: string, input: CustomFrameworkInput) {
    const owned = await this.prisma.framework.count({
      where: { ownerId: userId },
    });
    if (owned >= MAX_CUSTOM_FRAMEWORKS) {
      throw new BadRequestException(
        `You can keep up to ${MAX_CUSTOM_FRAMEWORKS} custom frameworks`,
      );
    }
    const framework = await this.prisma.framework.create({
      data: {
        slug: `custom-${randomUUID()}`,
        name: input.name,
        ownerId: userId,
        defaultRules: this.toJson(input),
      },
      select: SELECT,
    });
    return asCustom(framework);
  }

  async update(userId: string, id: string, input: CustomFrameworkInput) {
    await this.assertOwned(userId, id);
    const framework = await this.prisma.framework.update({
      where: { id },
      data: { name: input.name, defaultRules: this.toJson(input) },
      select: SELECT,
    });
    return asCustom(framework);
  }

  async remove(userId: string, id: string) {
    await this.assertOwned(userId, id);
    await this.prisma.framework.delete({ where: { id } });
    return { id, deleted: true };
  }

  preview(input: PreviewInput) {
    return this.compliance.preview(input.ticker, toEngineRules(input.rules));
  }

  private toJson(input: CustomFrameworkInput): Prisma.InputJsonValue {
    return JSON.parse(
      JSON.stringify({ rules: toEngineRules(input.rules) }),
    ) as Prisma.InputJsonValue;
  }

  /** Not yours and doesn't exist look the same, so ids can't be probed. */
  private async assertOwned(userId: string, id: string) {
    const found = await this.prisma.framework.findFirst({
      where: { id, ownerId: userId },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Framework not found');
  }
}
