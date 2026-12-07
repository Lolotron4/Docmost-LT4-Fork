// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Module } from '@nestjs/common';
import { StorageCheckService } from './storage-check/storage-check.service';
import { PagePermissionController } from './page-permission/page-permission.controller';
import { PagePermissionService } from './page-permission/page-permission.service';
import { TokenModule } from '../core/auth/token.module';
import { AuthModule } from '../core/auth/auth.module';
import { JoinCodeController } from './accounts/join-code.controller';
import { JoinCodeService } from './accounts/join-code.service';
import { SessionNameController } from './sessions/session-name.controller';
import { SsoController } from './sso/sso.controller';
import { SsoProviderService } from './sso/sso-provider.service';
import { SsoAuthService } from './sso/sso-auth.service';
import { MfaController } from './mfa/mfa.controller';
import { MfaService } from './mfa/mfa.service';
import { BaseController } from './base/base.controller';
import { BaseService } from './base/base.service';
import { AiController } from './ai/ai.controller';
import { AiService } from './ai/ai.service';
import { TemplateController } from './template/template.controller';
import { TemplateService } from './template/template.service';
import { TemplateAccessService } from './template/template-access.service';
import { AttachmentModule } from '../core/attachment/attachment.module';
import { PageModule } from '../core/page/page.module';
import { SpaceModule } from '../core/space/space.module';
import { AnnouncementController } from './announcement/announcement.controller';
import { AnnouncementService } from './announcement/announcement.service';
import { ApiKeyController } from './api-key/api-key.controller';
import { ApiKeyService } from './api-key/api-key.service';
import { DocxExportController } from './docx-export/docx-export.controller';
import { DocxExportService } from './docx-export/docx-export.service';
import { PageAccessModule } from '../core/page/page-access/page-access.module';
import { PersonalSpaceController } from './personal-space/personal-space.controller';
import { PersonalSpaceService } from './personal-space/personal-space.service';
import { PageVerificationController } from './page-verification/page-verification.controller';
import { PageVerificationService } from './page-verification/page-verification.service';
import { PageVerificationSchedulerService } from './page-verification/page-verification-scheduler.service';
import { ReadConfirmationController } from './read-confirmation/read-confirmation.controller';
import { ReadConfirmationService } from './read-confirmation/read-confirmation.service';
import { ClozeController } from './cloze/cloze.controller';
import { ClozeService } from './cloze/cloze.service';
import { PollController } from './poll/poll.controller';
import { PollService } from './poll/poll.service';
import { FreetextController } from './freetext/freetext.controller';
import { FreetextService } from './freetext/freetext.service';
import { PeerReviewController } from './peer-review/peer-review.controller';
import { PeerReviewService } from './peer-review/peer-review.service';
import { FlashcardsController } from './flashcards/flashcards.controller';
import { FlashcardsService } from './flashcards/flashcards.service';
import { GradesController } from './grades/grades.controller';
import { LearningPathController } from './learning-path/learning-path.controller';
import { LearningPathService } from './learning-path/learning-path.service';
import { GradesService } from './grades/grades.service';
import { GradeSourceRegistry } from './grades/grade-source';
import { ClozeGradeSource } from './grades/cloze-grade-source';
import { FreetextGradeSource } from './freetext/freetext-grade-source';
import { NotificationModule } from '../core/notification/notification.module';
import { AuditLogController } from './audit/audit-log.controller';
import { SecuritySettingsController } from './security/security-settings.controller';
import { ImportImageStoreService } from './document-import/import-image-store.service';
import { DocxImportService } from './document-import/docx-import.service';
import { PdfImportService } from './document-import/pdf-import.service';
import { AttachmentIndexService } from './attachment-search/attachment-index.service';
import { AttachmentSearchController } from './attachment-search/attachment-search.controller';
import { LdapService } from './ldap/ldap.service';
import { LdapController } from './ldap/ldap.controller';
import { Lt4IntegrationsModule } from './integrations/lt4-integrations.module';
import { Lt4McpModule } from './mcp/mcp.module';
import { RoleController } from './roles/role.controller';
import { RoleService } from './roles/role.service';
import { TaskController } from './tasks/task.controller';
import { TaskService } from './tasks/task.service';
import { TaskReminderService } from './tasks/task-reminder.service';
import { CollaborationModule } from '../collaboration/collaboration.module';
import { AssignmentController } from './assignment/assignment.controller';
import { AssignmentService } from './assignment/assignment.service';
import { PageStatsController } from './page-stats/page-stats.controller';
import { PageStatsService } from './page-stats/page-stats.service';
import { WebhookController } from './webhooks/webhook.controller';
import { WebhookService } from './webhooks/webhook.service';
import { WebhookDispatcherService } from './webhooks/webhook-dispatcher.service';
import { BackupController } from './backup/backup.controller';
import { BackupService } from './backup/backup.service';
import { WorkspaceModule } from '../core/workspace/workspace.module';
import { GroupModule } from '../core/group/group.module';
import { ScimController } from './scim/scim.controller';
import { ScimSettingsController } from './scim/scim-settings.controller';
import { ScimService } from './scim/scim.service';
import { ScimTokenService } from './scim/scim-token.service';
import { ScimAuthGuard } from './scim/scim-auth.guard';

@Module({
  imports: [TokenModule, AuthModule, PageModule, AttachmentModule, SpaceModule, PageAccessModule, NotificationModule, Lt4IntegrationsModule, Lt4McpModule, CollaborationModule, WorkspaceModule, GroupModule],
  controllers: [PagePermissionController, MfaController, JoinCodeController, SessionNameController, SsoController, BaseController, AiController, TemplateController, PersonalSpaceController, AnnouncementController, ApiKeyController, DocxExportController, PageVerificationController, ReadConfirmationController, AuditLogController, SecuritySettingsController, AttachmentSearchController, LdapController, RoleController, AssignmentController, PageStatsController, WebhookController, BackupController, TaskController, ScimController, ScimSettingsController, ClozeController, FreetextController, PeerReviewController, GradesController, FlashcardsController, PollController, LearningPathController],
  providers: [PagePermissionService, MfaService, JoinCodeService, SsoProviderService, SsoAuthService, BaseService, AiService, TemplateService, TemplateAccessService, PersonalSpaceService, AnnouncementService, ApiKeyService, DocxExportService, PageVerificationService, PageVerificationSchedulerService, ReadConfirmationService, ImportImageStoreService, DocxImportService, PdfImportService, AttachmentIndexService, LdapService, RoleService, AssignmentService, PageStatsService, WebhookService, WebhookDispatcherService, BackupService, TaskService, TaskReminderService, ScimService, ScimTokenService, ScimAuthGuard, StorageCheckService, ClozeService, FreetextService, PeerReviewService, FreetextGradeSource, GradeSourceRegistry, ClozeGradeSource, GradesService, FlashcardsService, PollService, LearningPathService],
  exports: [MfaService, TemplateAccessService, GradeSourceRegistry],
})
export class Lt4Module {}
