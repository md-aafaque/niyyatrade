import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/pipes/zod-validation.pipe';
import { CustomFrameworkService } from './custom-framework.service';
import {
  customFrameworkSchema,
  previewSchema,
  type CustomFrameworkInput,
  type PreviewInput,
} from './custom-framework.schema';

type AuthedRequest = { user: { sub: string } };

@ApiTags('Compliance')
@Controller('frameworks/custom')
@UseGuards(JwtAuthGuard)
export class CustomFrameworkController {
  constructor(private readonly frameworks: CustomFrameworkService) {}

  @Get()
  @ApiOperation({ summary: 'List my custom frameworks' })
  list(@Request() req: AuthedRequest) {
    return this.frameworks.list(req.user.sub);
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create a custom framework from the rule plugins' })
  create(
    @Request() req: AuthedRequest,
    @Body(new ZodValidationPipe(customFrameworkSchema))
    input: CustomFrameworkInput,
  ) {
    return this.frameworks.create(req.user.sub, input);
  }

  // Evaluates unsaved rules on one ticker; each call fetches fundamentals.
  @Post('preview')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Preview a draft framework on a ticker' })
  preview(@Body(new ZodValidationPipe(previewSchema)) input: PreviewInput) {
    return this.frameworks.preview(input);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Replace one of my custom frameworks' })
  update(
    @Request() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(customFrameworkSchema))
    input: CustomFrameworkInput,
  ) {
    return this.frameworks.update(req.user.sub, id, input);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete one of my custom frameworks' })
  remove(
    @Request() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.frameworks.remove(req.user.sub, id);
  }
}
