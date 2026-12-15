# v2.0 审计附表 · f5cb3b6

按源码静态扫描。端点权限以 SecurityConfiguration 和业务校验为准。旧版和新版共享登录，管理员接口需 ADMIN。登录和退出由过滤器处理，另有 Actuator 健康端点。

## 后端映射

|控制器|路径与操作|
|---|---|
|AccountAdminController.java|GET /api/v1/admin/accounts/mail<br>GET /api/v1/admin/accounts<br>POST /api/v1/admin/accounts<br>POST /api/v1/admin/accounts/{id}/status|
|AccountClosureController.java|POST /api/v1/auth/close-account<br>POST /api/v1/admin/accounts/{id}/delete|
|AuthController.java|GET /api/v1/auth/csrf<br>GET /api/v1/auth/me<br>POST /api/v1/auth/password<br>POST /api/v1/auth/preferences|
|MobileStudyController.java|GET /api/v1/learning/mobile<br>POST /api/v1/learning/mobile|
|PasswordRecoveryController.java|GET /api/v1/auth/password-recovery<br>POST /api/v1/auth/password-recovery<br>POST /api/v1/auth/password-reset|
|PasswordTransportController.java|POST /api/v1/auth/password-key|
|AudioAdminController.java|GET /api/v1/admin/audio/settings<br>POST /api/v1/admin/audio/settings/{language}<br>POST /api/v1/admin/audio/entries/{entryId}/resources/{resourceId}/regenerate|
|AudioController.java|POST /api/v1/audio/entries/{entryId}/resources/{resourceId}/ensure<br>POST /api/v1/audio/entries/{entryId}/resources/{resourceId}/regenerate<br>GET /api/v1/audio/versions/{versionId}|
|AudioFeedbackAdminController.java|GET /api/v1/admin/audio-feedback<br>GET /api/v1/admin/audio-feedback/{id}<br>POST /api/v1/admin/audio-feedback/{id}/regenerate<br>POST /api/v1/admin/audio-feedback/{id}/resolve|
|AudioFeedbackController.java|GET /api/v1/audio-feedback<br>POST /api/v1/audio-feedback|
|ContributionAdminController.java|GET /api/v1/admin/contributions<br>GET /api/v1/admin/contributions/{id}<br>POST /api/v1/admin/contributions/{id}/approve<br>POST /api/v1/admin/contributions/{id}/reject|
|ContributionController.java|GET /api/v1/contributions<br>GET /api/v1/contributions/{id}<br>POST /api/v1/contributions<br>POST /api/v1/contributions/{id}/withdraw|
|ContributionCreditController.java|GET /api/v1/dictionary/{id}/contributions|
|DictionaryAdminController.java|GET /api/v1/admin/dictionary<br>POST /api/v1/admin/dictionary<br>GET /api/v1/admin/dictionary/{id}<br>POST /api/v1/admin/dictionary/{id}/draft<br>POST /api/v1/admin/dictionary/{id}/publish<br>POST /api/v1/admin/dictionary/{id}/ban<br>GET /api/v1/admin/dictionary/{id}/history<br>POST /api/v1/admin/dictionary/{id}/history/{revision}/restore|
|DictionaryController.java|GET /api/v1/dictionary<br>GET /api/v1/dictionary/{id}|
|DictionaryImportController.java|POST /api/v1/admin/dictionary/imports/preview<br>GET /api/v1/admin/dictionary/imports<br>GET /api/v1/admin/dictionary/imports/{id}<br>POST /api/v1/admin/dictionary/imports/{id}/apply|
|LanguageAdminController.java|GET /api/v1/admin/languages<br>POST /api/v1/admin/languages/{code}|
|LanguageController.java|GET /api/v1/languages|
|LearningController.java|POST /api/v1/learning/recovery-check<br>POST /api/v1/learning/items/{itemId}/ear-focus<br>GET /api/v1/learning/wordbooks<br>POST /api/v1/learning/reconcile<br>POST /api/v1/learning/wordbooks<br>PUT /api/v1/learning/wordbooks/{wordbookId}<br>GET /api/v1/learning/wordbooks/{wordbookId}/items<br>GET /api/v1/learning/wordbooks/{wordbookId}/review-queue<br>POST /api/v1/learning/wordbooks/{wordbookId}/entries/{dictionaryEntryId}<br>POST /api/v1/learning/wordbooks/{wordbookId}/private-entries/{entryId}<br>DELETE /api/v1/learning/wordbooks/{wordbookId}/items/{itemId}<br>DELETE /api/v1/learning/wordbooks/{wordbookId}/entries/{dictionaryEntryId}<br>DELETE /api/v1/learning/wordbooks/{wordbookId}<br>POST /api/v1/learning/wordbooks/{wordbookId}/reset|
|LearningCsvImportController.java|POST /api/v1/learning/wordbooks/{bookId}/csv/preview<br>POST /api/v1/learning/wordbooks/{bookId}/csv/confirm|
|PersonalContentController.java|GET /api/v1/learning/items/{itemId}/content<br>PUT /api/v1/learning/items/{itemId}/content|
|PrivateEntryController.java|GET /api/v1/learning/private-entries<br>GET /api/v1/learning/private-entries/{id}<br>POST /api/v1/learning/private-entries<br>PUT /api/v1/learning/private-entries/{id}<br>DELETE /api/v1/learning/private-entries/{id}|
|ReviewController.java|POST /api/v1/learning/reviews<br>GET /api/v1/learning/items/{itemId}/reviews|
|SystemUsageController.java|GET /api/v1/admin/system/usage|
|DatabaseBackupController.java|GET /api/v1/admin/system/backups<br>POST /api/v1/admin/system/backups|
|SystemDictionaryAdminController.java|GET /api/v1/admin/system-dictionaries<br>GET /api/v1/admin/system-dictionaries/{code}<br>POST /api/v1/admin/system-dictionaries/{code}<br>POST /api/v1/admin/system-dictionaries/{code}/items<br>POST /api/v1/admin/system-dictionaries/{code}/items/{id}|
|SystemDictionaryReadController.java|GET /api/v1/system-dictionaries/CONTENT_SOURCE|

## 路由及入口保护

- /study → StudyPage · 登录或缓存账号
- / → HomePage · 登录或缓存账号
- /login → LoginPage · 公开入口，敏感操作另校验
- /forgot-password → PasswordRecoveryPage · 公开入口，敏感操作另校验
- /reset-password → PasswordResetPage · 公开入口，敏感操作另校验
- /offline → OfflinePage · 公开入口，敏感操作另校验
- /admin → AdminPage · 管理员在线
- /dictionary/:id? → DictionaryPage · 在线账号
- /learning → LearningPage · 登录或缓存账号
- /private-entries → PrivateEntriesPage · 在线账号
- /contributions → ContributionsPage · 在线账号
- /learning/items/:itemId → LearningContentPage · 登录或缓存账号
- /learning/:wordbookId/review → TrainingPage · 登录或缓存账号

## Flyway 增量（已有表的变更请查对应 SQL）

- V1__language_configuration.sql — language_config、language_review_type
- V2__user_accounts.sql — user_account、user_account_role、user_login_identifier
- V3__dictionary.sql — dictionary_entry、dictionary_revision
- V4__language_edit_version.sql — language_config
- V5__dictionary_import.sql — dictionary_entry、dictionary_import_batch
- V6__system_dictionary.sql — system_dictionary、system_dictionary_item
- V7__dictionary_source_release.sql — dictionary_source_release
- V8__learning_items_and_wordbooks.sql — wordbook、user_learning_item、wordbook_learning_item
- V9__review_events.sql — user_learning_item、learning_review_event
- V10__audio_generation.sql — tts_language_setting、audio_asset、audio_version
- V11__personal_entry_overrides.sql — personal_entry_override、personal_entry_override_change
- V12__private_entries.sql — personal_custom_entry、user_learning_item、private_entry_change、audio_asset、audio_object_cleanup
- V13__personal_pronunciations_and_examples.sql — personal_entry_override、audio_asset
- V14__dictionary_contributions.sql — dictionary_contribution_submission、dictionary_revision
- V15__dictionary_reading_search.sql — dictionary_entry
- V16__native_language.sql — user_account
- V17__account_administration.sql — user_account、account_admin_audit、account_password_reset
- V18__account_closure.sql — account_admin_audit、dictionary_revision
- V19__audio_feedback.sql — audio_feedback
- V20__password_transport_keys.sql — password_transport_key
- V21__audio_generation_usage.sql — audio_generation_usage
- V22__database_backups.sql — database_backup_job、database_backup_control、database_backup_object
- V23__mobile_study.sql — mobile_study

## 可执行测试入口

- backend/src/test/java/com/languagelean/ApplicationSmokeTest.java
- backend/src/test/java/com/languagelean/accounts/AccountAdminIntegrationTest.java
- backend/src/test/java/com/languagelean/accounts/AccountConfigurationTest.java
- backend/src/test/java/com/languagelean/accounts/AudioIntegrationTest.java
- backend/src/test/java/com/languagelean/accounts/AuthIntegrationTest.java
- backend/src/test/java/com/languagelean/accounts/BootstrapPasswordTest.java
- backend/src/test/java/com/languagelean/accounts/ContributionIntegrationTest.java
- backend/src/test/java/com/languagelean/accounts/DictionaryImportIntegrationTest.java
- backend/src/test/java/com/languagelean/accounts/DictionaryIntegrationTest.java
- backend/src/test/java/com/languagelean/accounts/LearningIntegrationTest.java
- backend/src/test/java/com/languagelean/accounts/PasswordHashingTest.java
- backend/src/test/java/com/languagelean/accounts/PasswordKeyCipherTest.java
- backend/src/test/java/com/languagelean/accounts/PasswordPolicyTest.java
- backend/src/test/java/com/languagelean/learning/FsrsParityTest.java
- backend/src/test/java/com/languagelean/learning/LearningCsvParserTest.java
- backend/src/test/java/com/languagelean/operations/backup/BackupArchiveTest.java
- backend/src/test/java/com/languagelean/operations/backup/DatabaseBackupIntegrationTest.java
- backend/src/test/java/com/languagelean/operations/backup/DatabaseBackupWorkerTest.java
- backend/src/test/java/com/languagelean/operations/backup/R2BackupObjectStoreTest.java
- backend/src/test/java/com/languagelean/reviews/domain/ReviewAggregationTest.java
- frontend/build/offlineShell.test.ts
- frontend/login-mobile.cjs
- frontend/mobile-check.cjs
- frontend/src/core/fsrs.test.ts
- frontend/src/core/reviews.test.ts
- frontend/src/core/training.test.ts
- frontend/src/features/audio/feedback.test.ts
- frontend/src/features/auth/store.test.ts
- frontend/src/features/dictionary/contributions.test.ts
- frontend/src/features/dictionary/translations.test.ts
- frontend/src/features/learning/overview.test.ts
- frontend/src/features/learning/sync.test.ts
- frontend/src/features/mobile/clips.test.ts
- frontend/src/features/mobile/study.test.ts
- frontend/src/features/operations/backups.test.ts
- frontend/src/features/operations/usage.test.ts
- frontend/src/platform/web/accountClosure.test.ts
- frontend/src/platform/web/audio.test.ts
- frontend/src/platform/web/cacheManagement.test.ts
- frontend/src/platform/web/database.test.ts
- frontend/src/platform/web/learningExport.test.ts
- frontend/src/platform/web/learningRecovery.test.ts
- frontend/src/platform/web/offlineLearning.test.ts
- frontend/src/platform/web/offlineScheduling.test.ts
- frontend/src/platform/web/personalContent.test.ts
- frontend/src/platform/web/reconciliation.test.ts
- frontend/src/platform/web/syncIssues.test.ts
- frontend/src/platform/web/trainingSessions.test.ts
- frontend/src/platform/web/wordbookMetadata.test.ts
- frontend/src/shared/api.test.ts
- frontend/src/shared/passwordEncryption.test.ts
- tools/test_jitendex_examples.py
- tools/test_tomoshi_to_postgres.py
