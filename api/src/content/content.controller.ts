import { Controller, Get, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { visibleContentWhere } from '../common/admin-scope';
import { viewerArea } from '../common/viewer-area';

/**
 * Public content lists. Each item carries its audience (membership category / subcategory slugs; both empty =
 * everyone) so the app can show members only what is meant for them. Content can also belong to one LGA: a
 * signed-in member sees content for every LGA plus their own LGA's; without a sign-in, only content for every LGA.
 */
@Controller('content')
@UseGuards(OptionalJwtGuard)
export class ContentController {
  constructor(private readonly prisma: PrismaService) {}

  private async areaWhere(user?: AuthenticatedUser) {
    const area = await viewerArea(this.prisma, user);
    return area === 'all' ? {} : visibleContentWhere(area);
  }

  @Get('resources') async resources(@CurrentUser() user?: AuthenticatedUser) {
    return this.prisma.resource.findMany({ where: { isActive: true, ...(await this.areaWhere(user)) }, orderBy: { createdAt: 'desc' } });
  }
  @Get('scholarships') async scholarships(@CurrentUser() user?: AuthenticatedUser) {
    return this.prisma.scholarship.findMany({ where: { isActive: true, deadline: { gte: new Date() }, ...(await this.areaWhere(user)) }, orderBy: { deadline: 'asc' } });
  }
  /** Open grants: no deadline (open all year) or a deadline that has not passed. Soonest deadline first. */
  @Get('grants') async grants(@CurrentUser() user?: AuthenticatedUser) {
    return this.prisma.grant.findMany({
      where: { isActive: true, AND: [{ OR: [{ deadline: null }, { deadline: { gte: new Date() } }] }, await this.areaWhere(user)] },
      orderBy: [{ deadline: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
    });
  }
}
