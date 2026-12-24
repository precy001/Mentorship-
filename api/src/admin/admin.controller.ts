import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CounsellorAvailability, UserRole, UserStatus } from '@prisma/client';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AdminService } from './admin.service';
import { AcceptCounsellorInvitationDto, AccountStatusDto, WhatsAppInvitationDto, CounsellorAvailabilityDto, CounsellorInvitationDto, ResourceDto, ScholarshipDto, GrantDto, TopicActiveDto, TopicAssignmentDto, TopicDto, UserRoleDto } from './admin.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { LgaActiveDto, LgaDto, RenameLgaDto, ServiceAreaActiveDto, ServiceAreaDto } from '../service-areas/service-areas.dto';
import { MAX_IMAGE_BYTES } from '../storage/image-validation';

type UploadedImage = { buffer: Buffer; mimetype: string; size: number };

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'SUPER_ADMIN')
export class AdminController {
  constructor(private readonly admin: AdminService) {}
  @Get('dashboard') dashboard() { return this.admin.dashboard(); }
  @Get('users') users(@Query('search') search?: string) { return this.admin.listUsers(search); }
  @Patch('users/:id/status') setStatus(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: AccountStatusDto) { return this.admin.setAccountStatus(actor, id, dto.status as UserStatus); }
  @Patch('users/:id/role') setRole(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: UserRoleDto) { return this.admin.setRole(actor, id, dto.role as UserRole); }
  @Post('counsellors/invitations') inviteCounsellor(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CounsellorInvitationDto) { return this.admin.inviteCounsellor(actor, dto.email, dto.topicIds); }
  /** Administrators create an invitation to share from their own WhatsApp (admin-only, like email invitations). */
  @Post('counsellors/invitations/whatsapp')
  inviteCounsellorByWhatsApp(@CurrentUser() actor: AuthenticatedUser, @Body() dto: WhatsAppInvitationDto) { return this.admin.inviteCounsellorByWhatsApp(actor, dto); }
  /** Requests from WhatsApp invitations that counsellors shared before invitations became admin-only. */
  @Get('counsellors/requests') counsellorRequests() { return this.admin.listCounsellorRequests(); }
  @Post('counsellors/requests/:id/approve') approveCounsellorRequest(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.approveCounsellorRequest(actor, id); }
  @Post('counsellors/requests/:id/decline') declineCounsellorRequest(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.declineCounsellorRequest(actor, id); }
  @Post('counsellors/invitations/accept')
  @Roles('MEMBER', 'COUNSELLOR')
  acceptCounsellorInvitation(@CurrentUser() user: AuthenticatedUser, @Body() body: AcceptCounsellorInvitationDto) { return this.admin.acceptCounsellorInvitation(user, body.token); }
  @Post('uploads/content-image')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES } }))
  uploadContentImage(@CurrentUser() actor: AuthenticatedUser, @UploadedFile() file?: UploadedImage) {
    if (!file) throw new BadRequestException('Choose an image to upload.');
    return this.admin.uploadContentImage(actor.id, file);
  }
  // LGAs and LCDAs (who can sign up where): admins can see them, but only the Super Admin (Dabyles) can add,
  // remove, rename or switch them on and off, because each one follows a partnership agreement.
  @Get('service-areas') serviceAreas() { return this.admin.listServiceAreas(); }
  @Post('service-areas') @Roles('SUPER_ADMIN') createServiceArea(@CurrentUser() actor: AuthenticatedUser, @Body() dto: ServiceAreaDto) { return this.admin.createServiceArea(actor.id, dto); }
  // Static LGA routes are declared before the :id routes so "lga" is never read as an id.
  @Patch('service-areas/lga/active') @Roles('SUPER_ADMIN') setLgaActive(@CurrentUser() actor: AuthenticatedUser, @Body() dto: LgaActiveDto) { return this.admin.setLgaActive(actor.id, dto.state, dto.lga, dto.isActive); }
  @Put('service-areas/lga') @Roles('SUPER_ADMIN') renameLga(@CurrentUser() actor: AuthenticatedUser, @Body() dto: RenameLgaDto) { return this.admin.renameLga(actor.id, dto.state, dto.lga, dto.newLga); }
  @Post('service-areas/lga/delete') @Roles('SUPER_ADMIN') deleteLga(@CurrentUser() actor: AuthenticatedUser, @Body() dto: LgaDto) { return this.admin.deleteLga(actor.id, dto.state, dto.lga); }
  @Put('service-areas/:id') @Roles('SUPER_ADMIN') updateServiceArea(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: ServiceAreaDto) { return this.admin.updateServiceArea(actor.id, id, dto); }
  @Patch('service-areas/:id/active') @Roles('SUPER_ADMIN') serviceAreaActive(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: ServiceAreaActiveDto) { return this.admin.setServiceAreaActive(actor.id, id, dto.isActive); }
  @Delete('service-areas/:id') @Roles('SUPER_ADMIN') deleteServiceArea(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.deleteServiceArea(actor.id, id); }
  @Get('resources') resources() { return this.admin.listResources(); }
  @Post('resources') createResource(@CurrentUser() actor: AuthenticatedUser, @Body() dto: ResourceDto) { return this.admin.createResource(actor.id, dto); }
  @Put('resources/:id') updateResource(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: ResourceDto) { return this.admin.updateResource(actor.id, id, dto); }
  @Delete('resources/:id') deleteResource(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.deleteResource(actor.id, id); }
  @Patch('resources/:id/active') resourceActive(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() body: TopicActiveDto) { return this.admin.setResourceActive(actor.id, id, body.isActive); }
  @Get('scholarships') scholarships() { return this.admin.listScholarships(); }
  @Post('scholarships') createScholarship(@CurrentUser() actor: AuthenticatedUser, @Body() dto: ScholarshipDto) { return this.admin.createScholarship(actor.id, dto); }
  @Put('scholarships/:id') updateScholarship(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: ScholarshipDto) { return this.admin.updateScholarship(actor.id, id, dto); }
  @Delete('scholarships/:id') deleteScholarship(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.deleteScholarship(actor.id, id); }
  @Patch('scholarships/:id/active') scholarshipActive(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() body: TopicActiveDto) { return this.admin.setScholarshipActive(actor.id, id, body.isActive); }
  @Get('grants') grants() { return this.admin.listGrants(); }
  @Post('grants') createGrant(@CurrentUser() actor: AuthenticatedUser, @Body() dto: GrantDto) { return this.admin.createGrant(actor.id, dto); }
  @Put('grants/:id') updateGrant(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: GrantDto) { return this.admin.updateGrant(actor.id, id, dto); }
  @Delete('grants/:id') deleteGrant(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.deleteGrant(actor.id, id); }
  @Patch('grants/:id/active') grantActive(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() body: TopicActiveDto) { return this.admin.setGrantActive(actor.id, id, body.isActive); }
  @Get('appointments') appointments() { return this.admin.listAppointments(); }
  @Get('audit-logs') auditLogs() { return this.admin.listAuditLogs(); }
  @Get('discussions/unassigned') unassignedDiscussions() { return this.admin.listUnassignedDiscussions(); }
  @Post('discussions/:id/auto-assign') autoAssign(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.autoAssignDiscussion(actor, id); }
  @Get('topics') topics() { return this.admin.listTopics(); }
  @Post('topics') createTopic(@CurrentUser() actor: AuthenticatedUser, @Body() dto: TopicDto) { return this.admin.createTopic(actor.id, dto.name, dto.description); }
  @Patch('topics/:id/active') topicActive(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() body: TopicActiveDto) { return this.admin.setTopicActive(actor.id, id, body.isActive); }
  @Patch('counsellors/:userId/topics') assignTopics(@CurrentUser() actor: AuthenticatedUser, @Param('userId') userId: string, @Body() dto: TopicAssignmentDto) { return this.admin.assignTopics(actor, userId, dto.topicIds); }
  @Patch('counsellors/:userId/availability') availability(@CurrentUser() actor: AuthenticatedUser, @Param('userId') userId: string, @Body() body: CounsellorAvailabilityDto) { return this.admin.counsellorAvailability(actor, userId, body.availability as CounsellorAvailability); }
}
