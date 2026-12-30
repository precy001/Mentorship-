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
  @Get('dashboard') dashboard(@CurrentUser() actor: AuthenticatedUser) { return this.admin.dashboard(actor); }
  /** ?search=…&role=MEMBER|COUNSELLOR|ADMIN|SUPER_ADMIN. LGA admins only ever get their own LGA's mentors and admins. */
  @Get('users') users(@CurrentUser() actor: AuthenticatedUser, @Query('search') search?: string, @Query('role') role?: string) { return this.admin.listUsers(actor, search, role); }
  @Patch('users/:id/status') setStatus(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: AccountStatusDto) { return this.admin.setAccountStatus(actor, id, dto.status as UserStatus); }
  /** Deletes an account (trash icon): an LGA admin their LGA's mentors, the Super Admin any account but a Super Admin's. */
  @Delete('users/:id') deleteAccount(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.deleteAccount(actor, id); }
  @Patch('users/:id/role') setRole(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: UserRoleDto) { return this.admin.setRole(actor, id, dto.role as UserRole, { state: dto.state, lga: dto.lga }); }
  @Post('counsellors/invitations') inviteCounsellor(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CounsellorInvitationDto) { return this.admin.inviteCounsellor(actor, dto.email, dto.topicIds, { state: dto.state, lga: dto.lga }); }
  /** Administrators create an invitation to share from their own WhatsApp (admin-only, like email invitations). */
  @Post('counsellors/invitations/whatsapp')
  inviteCounsellorByWhatsApp(@CurrentUser() actor: AuthenticatedUser, @Body() dto: WhatsAppInvitationDto) { return this.admin.inviteCounsellorByWhatsApp(actor, dto); }
  /** Requests from WhatsApp invitations that counsellors shared before invitations became admin-only. */
  @Get('counsellors/requests') counsellorRequests(@CurrentUser() actor: AuthenticatedUser) { return this.admin.listCounsellorRequests(actor); }
  @Post('counsellors/requests/:id/approve') approveCounsellorRequest(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.approveCounsellorRequest(actor, id); }
  @Post('counsellors/requests/:id/decline') declineCounsellorRequest(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.declineCounsellorRequest(actor, id); }
  @Post('counsellors/invitations/accept')
  @Roles('MEMBER', 'COUNSELLOR')
  acceptCounsellorInvitation(@CurrentUser() user: AuthenticatedUser, @Body() body: AcceptCounsellorInvitationDto) { return this.admin.acceptCounsellorInvitation(user, body.token); }
  @Post('uploads/content-image')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES } }))
  uploadContentImage(@CurrentUser() actor: AuthenticatedUser, @UploadedFile() file?: UploadedImage) {
    if (!file) throw new BadRequestException('Choose an image to upload.');
    return this.admin.uploadContentImage(actor, file);
  }
  // LGAs and LCDAs (who can sign up where). Only the Super Admin (Dabyles) adds, renames, deletes or switches a whole
  // LGA on and off, because each one follows a partnership agreement. An LGA admin manages the LCDAs inside their
  // own LGA (the service checks the LGA).
  @Get('service-areas') serviceAreas(@CurrentUser() actor: AuthenticatedUser) { return this.admin.listServiceAreas(actor); }
  @Post('service-areas') createServiceArea(@CurrentUser() actor: AuthenticatedUser, @Body() dto: ServiceAreaDto) { return this.admin.createServiceArea(actor, dto); }
  // Static LGA routes are declared before the :id routes so "lga" is never read as an id.
  @Patch('service-areas/lga/active') @Roles('SUPER_ADMIN') setLgaActive(@CurrentUser() actor: AuthenticatedUser, @Body() dto: LgaActiveDto) { return this.admin.setLgaActive(actor, dto.state, dto.lga, dto.isActive); }
  @Put('service-areas/lga') @Roles('SUPER_ADMIN') renameLga(@CurrentUser() actor: AuthenticatedUser, @Body() dto: RenameLgaDto) { return this.admin.renameLga(actor, dto.state, dto.lga, dto.newLga); }
  @Post('service-areas/lga/delete') @Roles('SUPER_ADMIN') deleteLga(@CurrentUser() actor: AuthenticatedUser, @Body() dto: LgaDto) { return this.admin.deleteLga(actor, dto.state, dto.lga); }
  @Put('service-areas/:id') updateServiceArea(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: ServiceAreaDto) { return this.admin.updateServiceArea(actor, id, dto); }
  @Patch('service-areas/:id/active') serviceAreaActive(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: ServiceAreaActiveDto) { return this.admin.setServiceAreaActive(actor, id, dto.isActive); }
  @Delete('service-areas/:id') deleteServiceArea(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.deleteServiceArea(actor, id); }
  @Get('resources') resources(@CurrentUser() actor: AuthenticatedUser) { return this.admin.listResources(actor); }
  @Post('resources') createResource(@CurrentUser() actor: AuthenticatedUser, @Body() dto: ResourceDto) { return this.admin.createResource(actor, dto); }
  @Put('resources/:id') updateResource(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: ResourceDto) { return this.admin.updateResource(actor, id, dto); }
  @Delete('resources/:id') deleteResource(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.deleteResource(actor, id); }
  @Patch('resources/:id/active') resourceActive(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() body: TopicActiveDto) { return this.admin.setResourceActive(actor, id, body.isActive); }
  @Get('scholarships') scholarships(@CurrentUser() actor: AuthenticatedUser) { return this.admin.listScholarships(actor); }
  @Post('scholarships') createScholarship(@CurrentUser() actor: AuthenticatedUser, @Body() dto: ScholarshipDto) { return this.admin.createScholarship(actor, dto); }
  @Put('scholarships/:id') updateScholarship(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: ScholarshipDto) { return this.admin.updateScholarship(actor, id, dto); }
  @Delete('scholarships/:id') deleteScholarship(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.deleteScholarship(actor, id); }
  @Patch('scholarships/:id/active') scholarshipActive(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() body: TopicActiveDto) { return this.admin.setScholarshipActive(actor, id, body.isActive); }
  @Get('grants') grants(@CurrentUser() actor: AuthenticatedUser) { return this.admin.listGrants(actor); }
  @Post('grants') createGrant(@CurrentUser() actor: AuthenticatedUser, @Body() dto: GrantDto) { return this.admin.createGrant(actor, dto); }
  @Put('grants/:id') updateGrant(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() dto: GrantDto) { return this.admin.updateGrant(actor, id, dto); }
  @Delete('grants/:id') deleteGrant(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.deleteGrant(actor, id); }
  @Patch('grants/:id/active') grantActive(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() body: TopicActiveDto) { return this.admin.setGrantActive(actor, id, body.isActive); }
  @Get('appointments') appointments(@CurrentUser() actor: AuthenticatedUser) { return this.admin.listAppointments(actor); }
  @Get('audit-logs') auditLogs(@CurrentUser() actor: AuthenticatedUser) { return this.admin.listAuditLogs(actor); }
  @Get('discussions/unassigned') unassignedDiscussions(@CurrentUser() actor: AuthenticatedUser) { return this.admin.listUnassignedDiscussions(actor); }
  /** Mentor follow-up: are mentors replying to their members, and what happened to appointments. */
  @Get('mentor-activity') mentorActivity(@CurrentUser() actor: AuthenticatedUser) { return this.admin.mentorActivity(actor); }
  @Post('discussions/:id/auto-assign') autoAssign(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.autoAssignDiscussion(actor, id); }
  @Get('topics') topics(@CurrentUser() actor: AuthenticatedUser) { return this.admin.listTopics(actor); }
  /** Trash icon: the Super Admin deletes a topic for every LGA, an LGA admin for their own LGA only. */
  @Delete('topics/:id') deleteTopic(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.deleteTopic(actor, id); }
  /** An LGA admin brings back a topic they deleted for their LGA. */
  @Post('topics/:id/restore') @Roles('ADMIN') restoreTopic(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) { return this.admin.restoreTopic(actor, id); }
  // Topics are shared by every LGA, so only the Super Admin creates them or switches them off.
  @Post('topics') @Roles('SUPER_ADMIN') createTopic(@CurrentUser() actor: AuthenticatedUser, @Body() dto: TopicDto) { return this.admin.createTopic(actor, dto.name, dto.description); }
  @Patch('topics/:id/active') @Roles('SUPER_ADMIN') topicActive(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string, @Body() body: TopicActiveDto) { return this.admin.setTopicActive(actor, id, body.isActive); }
  @Patch('counsellors/:userId/topics') assignTopics(@CurrentUser() actor: AuthenticatedUser, @Param('userId') userId: string, @Body() dto: TopicAssignmentDto) { return this.admin.assignTopics(actor, userId, dto.topicIds); }
  @Patch('counsellors/:userId/availability') availability(@CurrentUser() actor: AuthenticatedUser, @Param('userId') userId: string, @Body() body: CounsellorAvailabilityDto) { return this.admin.counsellorAvailability(actor, userId, body.availability as CounsellorAvailability); }
}
