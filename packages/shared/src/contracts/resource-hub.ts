import { z } from 'zod';
import { ApiDataSchema } from './common.js';
import { LauncherAppIdSchema } from './workspace-launcher.js';

export const WorkspaceCategoryRuleSchema = z
  .object({
    id: z.string(),
    dir: z.string(),
    name: z.string(),
    prefix: z.string(),
    description: z.string(),
    subfolders: z.array(z.string()),
    defaultClosure: z.array(z.string()),
  })
  .strict();

export const CreateWorkspaceByRuleInputSchema = z.object({
  categoryDir: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  parentDir: z.string().trim().max(80).optional(),
  goalNote: z.string().max(4000).optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  referenceUrl: z.string().trim().optional(),
  ideaTaskId: z.string().min(1).optional(),
  createGoal: z.boolean().optional(),
  launcher: LauncherAppIdSchema.optional(),
  autoLaunch: z.boolean().optional(),
});

export const CreateWorkspaceByRuleResultSchema = z
  .object({
    taskId: z.string(),
    displayCode: z.string(),
    goalId: z.string().nullable(),
    categoryDir: z.string(),
    folderName: z.string(),
    dirPath: z.string(),
    relativePath: z.string(),
    createdSubfolders: z.array(z.string()),
    migratedFiles: z.array(z.string()),
    launched: z.boolean(),
    launcher: LauncherAppIdSchema,
    commandPreview: z.string(),
    message: z.string(),
  })
  .strict();

export const HubToolItemSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    icon: z.string(),
    version: z.string(),
    type: z.string(),
    installType: z.string(),
    group: z.string(),
    categories: z.array(z.string()),
    tags: z.array(z.string()),
    description: z.string(),
    entry: z.string(),
    externalPath: z.string(),
    launchCmd: z.string(),
    dependencies: z.array(z.string()),
    usedBy: z.array(z.string()),
    mcpEntry: z.string(),
    mcpName: z.string(),
    capabilities: z.array(z.string()),
    dirName: z.string(),
    relPath: z.string(),
    absPath: z.string(),
    fromCatalog: z.boolean(),
    hasReadme: z.boolean(),
    mcpConfig: z.record(z.string(), z.unknown()).nullable(),
  })
  .strict();

export const CreateHubToolInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  id: z.string().trim().max(80).optional(),
  icon: z.string().trim().max(12).optional(),
  version: z.string().trim().max(40).optional(),
  type: z.string().trim().max(40).optional(),
  installType: z.string().trim().max(40).optional(),
  group: z.string().trim().max(40).optional(),
  categories: z.array(z.string().trim().min(1)).optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  description: z.string().max(2000).optional(),
  entry: z.string().max(300).optional(),
  launchCmd: z.string().max(400).optional(),
  mcpEntry: z.string().max(300).optional(),
  mcpName: z.string().max(80).optional(),
  capabilities: z.array(z.string().trim().min(1)).optional(),
});

export const HubToolsListResultSchema = z
  .object({
    hubRoot: z.string(),
    toolsDir: z.string(),
    tools: z.array(HubToolItemSchema),
    total: z.number().int(),
  })
  .strict();

export const HubAssetMediaTypeSchema = z.enum([
  'folder',
  'video',
  'audio',
  'image',
  'hdr',
  'model3d',
  'html',
  'pdf',
  'markdown',
  'text',
  'archive',
  'llm',
  'opensource',
  'other',
]);

export const HubAssetCategoryMetaSchema = z
  .object({
    id: z.string(),
    dir: z.string(),
    name: z.string(),
    desc: z.string(),
  })
  .strict();

export const HubAssetItemSchema = z
  .object({
    id: z.string(),
    isExternal: z.boolean(),
    isDir: z.boolean(),
    relPath: z.string(),
    localPath: z.string(),
    name: z.string(),
    category: z.string(),
    catId: z.string(),
    mediaType: HubAssetMediaTypeSchema,
    ext: z.string(),
    size: z.number(),
    mtime: z.string(),
    title: z.string(),
    sourceType: z.string(),
    license: z.string(),
    sourceUrl: z.string(),
    specs: z.string(),
    note: z.string(),
    favorite: z.boolean(),
    tags: z.array(z.string()),
    childCount: z.number().int().optional(),
    previewable: z.boolean(),
  })
  .strict();

export const HubAssetBreadcrumbSchema = z
  .object({
    name: z.string(),
    path: z.string(),
  })
  .strict();

export const HubAssetBrowseResultSchema = z
  .object({
    hubRoot: z.string(),
    assetsDir: z.string(),
    path: z.string(),
    parentPath: z.string(),
    breadcrumbs: z.array(HubAssetBreadcrumbSchema),
    mode: z.enum(['tree', 'flat']),
    categories: z.array(HubAssetCategoryMetaSchema),
    folders: z.array(HubAssetItemSchema),
    files: z.array(HubAssetItemSchema),
    tags: z.array(z.string()),
    counts: z.record(z.string(), z.number().int()),
    total: z.number().int(),
    truncated: z.boolean(),
  })
  .strict();

export const UpdateHubAssetMetaInputSchema = z.object({
  relPath: z.string().min(1),
  title: z.string().trim().max(200).optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  note: z.string().max(4000).optional(),
  specs: z.string().max(400).optional(),
  license: z.string().max(200).optional(),
  sourceUrl: z.string().max(1000).optional(),
  sourceType: z.string().max(60).optional(),
  favorite: z.boolean().optional(),
});

export const ArchiveFileToHubAssetsInputSchema = z.object({
  sourcePath: z.string().trim().min(1),
  assetCategoryDir: z.string().trim().min(1),
  title: z.string().trim().max(200).optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  note: z.string().max(2000).optional(),
  sourceTaskId: z.string().optional(),
});

export const ArchiveFileToHubAssetsResultSchema = z
  .object({
    assetId: z.string(),
    relPath: z.string(),
    absPath: z.string(),
    categoryDir: z.string(),
    title: z.string(),
    tags: z.array(z.string()),
  })
  .strict();

export const HubAssetTextPreviewSchema = z
  .object({
    relPath: z.string(),
    name: z.string(),
    ext: z.string(),
    mediaType: HubAssetMediaTypeSchema,
    size: z.number(),
    truncated: z.boolean(),
    content: z.string(),
  })
  .strict();

export const HubSkillItemSchema = z
  .object({
    name: z.string(),
    primaryFrom: z.string(),
    allSources: z.array(z.string()),
    hasSkillMd: z.boolean(),
    description: z.string(),
    fromGithub: z.boolean(),
    githubKind: z.string(),
    githubUrl: z.string(),
    scenes: z.array(z.string()),
    relPath: z.string(),
    absPath: z.string(),
  })
  .strict();

export const HubSkillsListResultSchema = z
  .object({
    hubRoot: z.string(),
    hubPath: z.string(),
    skills: z.array(HubSkillItemSchema),
    total: z.number().int(),
    sceneCounts: z.record(z.string(), z.number().int()),
    sourceCounts: z.record(z.string(), z.number().int()),
  })
  .strict();

export const MarkdownContentResultSchema = z
  .object({
    title: z.string(),
    path: z.string(),
    content: z.string(),
  })
  .strict();

export const OpenPathResultSchema = z
  .object({
    opened: z.boolean(),
    path: z.string(),
  })
  .strict();

export type WorkspaceCategoryRule = z.infer<typeof WorkspaceCategoryRuleSchema>;
export type CreateWorkspaceByRuleInput = z.infer<typeof CreateWorkspaceByRuleInputSchema>;
export type CreateWorkspaceByRuleResult = z.infer<typeof CreateWorkspaceByRuleResultSchema>;
export type HubToolItem = z.infer<typeof HubToolItemSchema>;
export type CreateHubToolInput = z.infer<typeof CreateHubToolInputSchema>;
export type HubToolsListResult = z.infer<typeof HubToolsListResultSchema>;
export type HubAssetMediaType = z.infer<typeof HubAssetMediaTypeSchema>;
export type HubAssetCategoryMeta = z.infer<typeof HubAssetCategoryMetaSchema>;
export type HubAssetItem = z.infer<typeof HubAssetItemSchema>;
export type HubAssetBrowseResult = z.infer<typeof HubAssetBrowseResultSchema>;
export type UpdateHubAssetMetaInput = z.infer<typeof UpdateHubAssetMetaInputSchema>;
export type ArchiveFileToHubAssetsInput = z.infer<typeof ArchiveFileToHubAssetsInputSchema>;
export type ArchiveFileToHubAssetsResult = z.infer<typeof ArchiveFileToHubAssetsResultSchema>;
export type HubAssetTextPreview = z.infer<typeof HubAssetTextPreviewSchema>;
export type HubSkillItem = z.infer<typeof HubSkillItemSchema>;
export type HubSkillsListResult = z.infer<typeof HubSkillsListResultSchema>;

export const WorkspaceCategoryRuleListResponseSchema = ApiDataSchema(
  z.array(WorkspaceCategoryRuleSchema)
);
export const CreateWorkspaceByRuleResponseSchema = ApiDataSchema(
  CreateWorkspaceByRuleResultSchema
);
export const HubToolsListResponseSchema = ApiDataSchema(HubToolsListResultSchema);
export const HubToolItemResponseSchema = ApiDataSchema(HubToolItemSchema);
export const HubAssetBrowseResponseSchema = ApiDataSchema(HubAssetBrowseResultSchema);
export const HubAssetItemResponseSchema = ApiDataSchema(HubAssetItemSchema);
export const ArchiveFileToHubAssetsResponseSchema = ApiDataSchema(
  ArchiveFileToHubAssetsResultSchema
);
export const HubAssetTextPreviewResponseSchema = ApiDataSchema(HubAssetTextPreviewSchema);
export const HubSkillsListResponseSchema = ApiDataSchema(HubSkillsListResultSchema);
export const MarkdownContentResponseSchema = ApiDataSchema(MarkdownContentResultSchema);
export const OpenPathResponseSchema = ApiDataSchema(OpenPathResultSchema);
