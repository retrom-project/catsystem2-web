// SPDX-License-Identifier: MPL-2.0
// Static type definitions for CatSystem2 native ABI declarations, semantic catalogs,
// signature validation, message routing, and FES common head registrations.

export type NativePointerDirection = 'in' | 'out' | 'inout' | 'unknown';
export type NativeAddressSpace = 'vm' | 'native' | 'pe' | 'unknown';
export type NativeCharacterEncoding = 'unknown' | 'bytes' | 'CP932' | 'UTF-8';
export type NativeHandleOwnership = 'unknown' | 'borrowed' | 'owned';
export type NativeControlCode = 0 | 1 | 2 | 3 | 4 | 5;
export type NativeSignatureReviewStatus = 'declared' | 'reviewed' | 'needs-review' | 'recovered';

interface NativeTypeBase {
  readonly description?: string;
  readonly meaning?: string;
}

export interface NativeUnknownType extends NativeTypeBase {
  readonly kind: 'unknown' | 'ignored';
}

export interface NativeBitsType extends NativeTypeBase {
  readonly kind: 'bits';
  readonly bits: 32;
  readonly initialization?: 'uninitialized';
}

export interface NativeIntegerType extends NativeTypeBase {
  readonly kind: 'integer';
  readonly bits: 8 | 16 | 32;
  readonly signed: boolean;
}

export interface NativeFloatType extends NativeTypeBase {
  readonly kind: 'float';
  readonly bits: 32;
}

export interface NativeBooleanType extends NativeTypeBase {
  readonly kind: 'boolean';
  readonly availability?: 'conditional';
}

export interface NativeVoidType extends NativeTypeBase {
  readonly kind: 'void';
  readonly completion?: 'suspend';
}

export interface NativePointerType extends NativeTypeBase {
  readonly kind: 'pointer';
  readonly addressSpace: NativeAddressSpace;
  readonly direction: NativePointerDirection;
  readonly target: NativeType;
}

export interface NativeCharacterType extends NativeTypeBase {
  readonly kind: 'character';
  readonly bits: 8;
  readonly encoding: NativeCharacterEncoding;
}

export interface NativeFormatStringType extends NativeTypeBase {
  readonly kind: 'format-string';
  readonly encoding: NativeCharacterEncoding;
}

export interface NativeRecordType extends NativeTypeBase {
  readonly kind: 'record';
  readonly name: string;
}

export interface NativeHandleType extends NativeTypeBase {
  readonly kind: 'handle';
  readonly handleKind: string;
  readonly ownership: NativeHandleOwnership;
}

export interface NativeObjectIDType extends NativeTypeBase {
  readonly kind: 'object-id';
  readonly objectKind: string;
}

export interface NativeVariadicType extends NativeTypeBase {
  readonly kind: 'variadic';
  readonly role: 'format-arguments' | 'ignored-arguments';
  readonly elementType: NativeType;
}

export interface NativeUnionType extends NativeTypeBase {
  readonly kind: 'union';
  readonly alternatives: readonly NativeType[];
}

export type NativeType =
  | NativeUnknownType
  | NativeBitsType
  | NativeIntegerType
  | NativeFloatType
  | NativeBooleanType
  | NativeVoidType
  | NativePointerType
  | NativeCharacterType
  | NativeFormatStringType
  | NativeRecordType
  | NativeHandleType
  | NativeObjectIDType
  | NativeVariadicType
  | NativeUnionType;

export interface NativeParameter {
  readonly name: string;
  readonly description: string;
  readonly type: NativeType;
}

export interface NativeIgnoredParameters {
  readonly kind: 'ignored';
  readonly description: string;
}

export type NativeParameters = readonly NativeParameter[] | NativeIgnoredParameters | null;

export interface NativeSignature {
  readonly argumentWords: number | null;
  readonly parameters: NativeParameters;
  readonly result: NativeType;
  readonly controlCodes: readonly NativeControlCode[];
  readonly resultWritten: boolean | null;
  readonly review?: NativeSignatureReviewStatus;
  readonly reviewReason?: string;
}

export interface NativeSignaturePatch {
  readonly argumentWords?: number | null;
  readonly parameters?: NativeParameters;
  readonly result?: NativeType;
  readonly controlCodes?: readonly NativeControlCode[];
  readonly resultWritten?: boolean | null;
  readonly review?: NativeSignatureReviewStatus;
  readonly reviewReason?: string;
}

export interface NativeSignatureGroup {
  readonly ids: readonly number[];
  readonly fields: NativeSignaturePatch;
}

export type NativeSignatureContractField =
  | 'argumentWords'
  | 'parameters'
  | 'result'
  | 'controlCodes'
  | 'resultWritten';

export interface NativeSignatureContract {
  readonly argumentWords: number | null;
  readonly parameters: unknown;
  readonly result: unknown;
  readonly controlCodes: readonly NativeControlCode[];
  readonly resultWritten: boolean | null;
}

export type NativeTableName = 'main' | 'generic' | 'particle-v1' | 'particle-v2';
export type NativeSlotStatus = 'unknown' | 'declared' | 'recovered' | 'reserved' | 'constant-zero';
export type NativeDefaultSlotStatus = 'reserved' | 'unknown' | 'constant-zero';

export interface NativeSemanticEntry {
  readonly name: string | null;
  readonly family: string;
  readonly signature: NativeSignature;
}

export type NativeSemanticTable = Readonly<Record<number, NativeSemanticEntry>>;
export type NativeSemanticsCatalog = Readonly<Record<NativeTableName, NativeSemanticTable>>;
export type NativeSlotDefaults = Readonly<Record<NativeDefaultSlotStatus, NativeSemanticEntry>>;

export interface NativeResolvedEntry extends NativeSemanticEntry {
  readonly id: number;
  readonly canonicalID?: number;
  readonly status: NativeSlotStatus;
  readonly parameters: NativeParameters;
  readonly result: NativeType;
  readonly controlCodes: readonly NativeControlCode[];
  readonly observedArgumentWords?: readonly number[];
  readonly evidence?: string;
  readonly migrationReview?: Readonly<Record<string, unknown>>;
}

export interface NativeResolvedTable {
  readonly count: number;
  readonly entries: readonly NativeResolvedEntry[];
}

export type NativeResolvedTables = Readonly<Record<NativeTableName, NativeResolvedTable>>;

export interface NativeTableRegistrationGroup<T> {
  readonly ids: readonly number[];
  readonly value: T;
}

export interface NativeTableRegistration {
  readonly count: number;
  readonly slots: Readonly<Partial<Record<NativeSlotStatus, readonly number[]>>>;
  readonly canonicalAliases?: Readonly<Record<number, number>>;
  readonly signatures?: readonly NativeSignatureGroup[];
  readonly observedArgumentWords?: readonly NativeTableRegistrationGroup<readonly number[]>[];
  readonly evidence?: readonly NativeTableRegistrationGroup<string>[];
  readonly migrationReview?: readonly NativeTableRegistrationGroup<
    Readonly<Record<string, unknown>>
  >[];
}

export type NativeTableRegistrations = Readonly<Record<NativeTableName, NativeTableRegistration>>;

export interface FESNameCrossref {
  readonly contractId: string;
  readonly kind: 'name-crossref-only';
}

export interface FESCommonHeadWaitReview {
  readonly binding: 'native-wait';
  readonly selectors: readonly ('frame' | 'tag' | 'string' | 'privateflag')[];
  readonly operandBytes?: number;
  readonly tagRecordCode?: number;
  readonly tagBytes?: number;
  readonly referenceDefaultIndex: number;
}

export interface FESCommonHeadResetReview {
  readonly binding: 'active-reference-null';
  readonly operandGetters: number;
  readonly returnWord: number;
  readonly recordCode: number;
  readonly referenceBytes: number;
  readonly reference: 'null';
}

export interface FESCommonHeadLockReview {
  readonly binding: 'active-lock-int32';
  readonly operandGetters: number;
  readonly returnWord: number;
  readonly recordCode: number;
  readonly scalar: 'signed-int32';
  readonly defaultValue: number;
}

export type FESCommonHeadBindingReview =
  | FESCommonHeadWaitReview
  | FESCommonHeadResetReview
  | FESCommonHeadLockReview;

export type FESCommonHeadDispatchBinding =
  | 'active-reference-null'
  | 'active-lock-int32'
  | 'native-wait';

export interface FESCommonHeadEntry {
  readonly keyword: string;
  readonly semanticLink: string | null;
  readonly dispatchBinding: FESCommonHeadDispatchBinding | null;
  readonly nameCrossrefs: readonly FESNameCrossref[];
  readonly waitPolicy?: FESCommonHeadWaitReview;
}

export interface FESCommonHeadRegistration {
  readonly shared: readonly string[];
  readonly additions: readonly string[];
  readonly count: number;
  readonly complete: boolean;
  readonly comparison: 'byte-exact-cstring';
  readonly reviewedBindings: readonly string[];
}

export type FESCommonHeadLookupResult =
  | { readonly kind: 'absent' }
  | { readonly kind: 'unreviewed' }
  | { readonly kind: 'present'; readonly entry: FESCommonHeadEntry };

export type ABIMessageDirection = 'raw' | 'canonical';

export interface ABIMessageRule {
  readonly min: number | null;
  readonly max: number | null;
  readonly offset: number;
  readonly kinds?: readonly number[];
  readonly exceptKinds?: readonly number[];
}

export interface ABIMessageChannel {
  readonly unmapped?: 'identity' | 'reject';
  readonly raw?: readonly ABIMessageRule[];
  readonly canonical?: readonly ABIMessageRule[];
}

export interface MapABIMessageOptions {
  readonly required?: boolean;
}

export interface NativeABIMessages {
  readonly screenEvent: number | null;
  readonly tilePlaneCommand: number | null;
  readonly root: {
    readonly start: number;
    readonly captionWide: boolean;
    readonly soundReset: number;
    readonly field?: number;
  };
  readonly movieInput: {
    readonly query: number;
    readonly gate: number;
  };
  readonly channels: Readonly<Record<string, ABIMessageChannel>>;
  readonly scriptNotifications?: Readonly<Record<number, number>>;
  readonly windowDirectClose?: number;
  readonly windowCloseConfirmation?: {
    readonly caption: string;
    readonly template: string;
    readonly [key: string]: unknown;
  };
  readonly windowTitleConfirmation?: Readonly<Record<string, unknown>>;
  readonly scriptBaseOnly?: readonly number[];
  readonly soundBaseOnly?: readonly number[];
  readonly scriptForward?: readonly number[];
  readonly imageOwnerOffset?: number;
  readonly taskDumpWrapper?: number;
  readonly areaNonReceiver?: number | null;
  readonly areaAdditionalServices?: readonly number[];
  readonly areaServiceKinds?: Readonly<Record<string, unknown>>;
  readonly areaQueriesRequireReply?: boolean;
  readonly areaLifecycleKinds?: readonly number[];
  readonly cursorVisibility?: number;
  readonly windowClosePreparation?: boolean;
  readonly legacyTailSlots?: boolean;
  readonly view3dBase?: number | null;
  readonly mesListTaskKind?: number | null;
  readonly changeWPTaskKind?: number | null;
}

export type RegisteredABIProfile =
  | 'amakano-engine-2.6.1.73'
  | 'sdk-4.01-engine-2.6.1.74'
  | 'amakano-ss-plus-engine-2.6.1.74'
  | 'nekopara-vol3-engine-2.6.1.76'
  | 'island-engine-2.6.1.80'
  | 'amakano2-engine-2.6.1.90'
  | 'witchgarden-engine-2.6.1.92'
  | 'amakano2-plus-engine-2.6.1.92'
  | 'rebellions-jp-engine-2.6.1.63'
  | 'bokutomo-engine-2.6.1.67'
  | 'harukaze-engine-2.6.1.68'
  | 'grisaia3-jp-engine-2.6.1.58'
  | 'futsuuno-engine-2.6.1.39'
  | 'grisaia2-jp-engine-2.6.1.37'
  | 'grisaia-jp-engine-2.6.1.23'
  | 'utatemeguri-engine-2.5.3.19';

export type NativeStartupService =
  | 'steam-if-capable'
  | 'startup-sound'
  | 'textures'
  | 'global-strings'
  | 'title'
  | 'm2'
  | 'root-script';

export interface NativeABIStartup {
  readonly applicationServices: readonly NativeStartupService[];
  readonly titleMode: 'raw' | 'global-string';
  readonly verification: {
    readonly cipher: 'blowfish-le32';
    readonly codeEncoding: 'cp932' | 'utf8';
    readonly comparison: 'decrypted-c-string' | 'open-cs2-literal';
    readonly defaultCodeBytes?: readonly number[] | null;
  };
  readonly resourceCheck: 'before-defaults' | 'after-preferences';
  readonly accelerators: string;
  readonly loosePath?: string;
}

export interface NativeABICapabilities {
  readonly effekseerTask: boolean;
  readonly embeddedJavaScript: boolean;
  readonly view3dTask?: boolean;
  readonly cubeFlipGridHeightProduct: boolean | null;
  readonly bitmapColorQuery?: boolean;
  readonly nameTableAliases: boolean;
  readonly steam: boolean | null;
  readonly windowReturnTitle: boolean | null;
  readonly windowBaseAccelerators: boolean | null;
  readonly windowLanguageAccelerators: boolean | null;
  readonly broadcast: boolean | null;
  readonly recordQueues: boolean | null;
  readonly unicodeOutput: boolean;
  readonly utf8Primitives: boolean | null;
  readonly utf8Text: boolean | null;
  readonly emoteFes: boolean | null;
  readonly engineWorkers: boolean | null;
  readonly hapMovieAnsiDriverPath: boolean | null;
  readonly windowsMediaReader: boolean | null;
  readonly systemEntropy: boolean | null;
  readonly inputNullText: boolean | null;
  readonly taskDumpTopWriter: boolean | null;
}

export interface NativeABIConfigurationLayout {
  readonly encoding: 'CP932' | 'UTF-16LE';
  readonly fontBytes: number;
  readonly fontCount?: 1 | 2;
  readonly styleBytes?: number;
  readonly keyNameBytes: number;
  readonly keyRows?: 32 | 64 | 80;
  readonly keyStride: number;
  readonly bytes: number;
  readonly ownerOffset?: number;
}

export interface NativeABIText {
  readonly settingsCharacterBytes: 1 | 2;
  readonly pathBytes: number;
  readonly debugPrintByteLimit: number;
  readonly freeTypeVersion?: '2.4.8' | '2.7.1';
  readonly freeTypeCharacterEncoding?: string;
  readonly utf8CrBreaksLine?: boolean;
  readonly legacyGlyphPixelOrigin?: boolean;
  readonly configurationLayout: NativeABIConfigurationLayout;
  readonly fesLayouts: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly layoutModes: readonly string[];
  readonly resourceMessages: {
    readonly first: {
      readonly nv: number | null;
      readonly cp932: number | null;
      readonly utf8: number | null;
    };
    readonly clearCategory?: boolean;
    readonly cp932RemainingIsComplete?: boolean;
    readonly cp932RetainsImageFontBuffer?: boolean;
    readonly maxOperation?: number;
  };
  readonly [key: string]: unknown;
}

export interface NativeABIConfiguration {
  readonly defaults: {
    readonly font: string;
    readonly title: string;
    readonly message: readonly number[];
    readonly effect: readonly number[];
    readonly window: readonly number[];
    readonly voiceRecords: {
      readonly count: 32 | 48;
      readonly firstByte: number;
      readonly stride: 4 | 88 | 116;
      readonly flat?: boolean;
      readonly enabled: number;
      readonly masterPercent: number;
      readonly group: number;
      readonly playWhenNamed?: boolean;
    };
    readonly contVoice: number;
    readonly rawVolumePercent: number;
    readonly rawVolumes?: readonly number[];
  };
  readonly blockSizes: readonly [number, number, number, number];
  readonly extendedPreferences: boolean;
  readonly language: boolean | null;
  readonly keyHide: boolean;
  readonly windowActive: boolean | null;
  readonly sceneAnimation: boolean | null;
  readonly sceneSkip?: boolean;
  readonly saveIncludesSoundPreferences?: boolean;
  readonly fontPreferenceLimit?: number | null;
  readonly extendedQueries: boolean | null;
  readonly memory?: Readonly<Record<string, unknown>>;
  readonly systemVoiceIncludesPreferenceBlocks?: boolean;
  readonly systemVoiceQueryWordIndex?: number;
  readonly preferenceOmittedFields?: readonly string[];
  readonly systemVoiceRows?: 0 | 32 | 48;
}

export interface NativeABIFileIO {
  readonly rawModeAndBoundedBuffer: boolean;
  readonly defaultReadOnly?: boolean;
}

export interface NativeABIInput {
  readonly planeSourceViaInput?: boolean;
  readonly bitmapMaskNativeRows?: boolean;
  readonly cursorWarpNativeBounds?: boolean;
  readonly cursorWarpRequiresForeground?: boolean;
  readonly activeQueryUsesRawWord?: boolean;
  readonly legacyPlaneRegistration?: boolean;
  readonly mouseReleaseUpdatesSampled?: boolean;
  readonly planeSourceUsesRawWord?: boolean;
}

export interface NativeABISound {
  readonly textToSpeech?: boolean;
  readonly m2LevelArrayMessage?: number;
  readonly legacyTypes: readonly string[];
  readonly legacyVolumeAliases: Readonly<Record<string, number>>;
  readonly filenamePolicy: {
    readonly classification: 'ascii-byte-directory' | 'cp932-pair-directory';
    readonly pairs: 'wide' | 'standard';
    readonly maximumBytes?: number;
    readonly caseFold?: string;
    readonly lastSeparatorZero?: string;
    readonly extensionScan?: string;
    readonly headComparison?: string;
    readonly directoryComparison?: string;
  };
  readonly banks: number;
  readonly controlBytes: number | null;
  readonly firstMessage: number;
  readonly lastMessage: number;
  readonly missingIdPathFields: readonly string[] | null;
  readonly sameIdAllowsUnconfiguredSoundTree?: boolean;
  readonly allowQuotedFesNames: boolean | null;
  readonly crossfade: boolean;
  readonly delegateFrom: number | null;
  readonly fesExtensions: boolean | null;
  readonly fesLoadParameters: boolean;
  readonly completionFrame: boolean | null;
  readonly loopPointEndPolicy?: 'strict-order' | 'allow-unordered';
  readonly loadMessageFormat?: 'filename';
  readonly loadCategoryRange?: readonly [number, number];
  readonly msADPCMFullDataChunk?: boolean;
  readonly fesPlaybackUpdates?: boolean;
  readonly [key: string]: unknown;
}

export interface NativeABIFES {
  readonly commonHeads: FESCommonHeadRegistration;
  readonly variableBankOffset: number;
  readonly configurationMessage: {
    readonly liveObjects: boolean;
    readonly notification: 'MES_CHANGECONFIG' | null;
    readonly filenameComparison: 'c-locale-ascii' | null;
  };
  readonly controlResources: Readonly<Record<string, unknown>>;
  readonly fileList: {
    readonly patternEncoding: 'cp932' | 'cp932-as-utf16le' | null;
    readonly keyEncoding: 'cp932' | 'utf16le' | null;
  };
  readonly macroLiterals: {
    readonly string: 'raw' | 'unescape-quote';
    readonly character: 'raw' | 'wrap-raw';
  };
  readonly sharedIntegerRandom?: boolean;
  readonly discardLiteralAssignmentWrites?: boolean;
  readonly definitionMissIsDiagnostic?: boolean;
  readonly frameDecodeResources?: boolean;
  readonly imageCoordModeUsesLocalPosition?: boolean;
  readonly imageOriginFromOffset?: boolean;
  readonly buttonLockFreezesRegion?: boolean;
  readonly configurationOperandOrder?: 'value-extras-key';
  readonly definitionTypes?: readonly string[];
  readonly [key: string]: unknown;
}

export interface NativeABIGraphics {
  readonly dividedMesh: Readonly<Record<string, unknown>>;
  readonly planeInheritanceUsesRenderer: boolean;
  readonly planeInheritanceReceiverKinds?: readonly number[];
  readonly drawEnablePendingPolicy: 'value' | 'rising-edge' | null;
  readonly textureCapsPolicy: 'virtual-d3d9' | null;
  readonly texturedBoundsQuery: 'model-and-pages' | null;
  readonly positionedAreaWipeKinds: readonly number[];
  readonly renderSources: {
    readonly stride: number;
    readonly bytes: number;
  };
  readonly retainedBytes: number;
  readonly [key: string]: unknown;
}

export interface NativeABIFloatingPoint {
  readonly x87ControlWord: 0x7f | null;
  readonly mxcsr: 0x1f80 | null;
  readonly precisionBits: 24;
  readonly rounding: 'nearest';
  readonly evidence?: string;
}

export interface NativeABISharedFields {
  readonly id: string;
  readonly profile: string;
  readonly engineVersion: string;
  readonly executableSha256?: string;
  readonly xmlEncoding: 'Shift_JIS' | 'UTF-8';
  readonly framePacing?: 'observed-cooperative-wait';
  readonly tileGame: Readonly<Record<string, unknown>>;
  readonly math: Readonly<Record<string, unknown>>;
  readonly motion: Readonly<Record<string, unknown>>;
  readonly scene: Readonly<Record<string, unknown>>;
  readonly particle: Readonly<Record<string, unknown>>;
  readonly text: NativeABIText;
  readonly configuration: NativeABIConfiguration;
  readonly globalFile: {
    readonly growthBytes: 0x10000 | 0x80000;
    readonly optionalTaskRecords?: boolean;
    readonly hostDataRequiresExplicitZeroRecord?: boolean;
    readonly timestampMinimumBytes?: number;
    readonly timestampRequiresMappedOutputs?: boolean;
  };
  readonly stringBank: {
    readonly emptyGetResult: 0 | 1;
    readonly cssOwnerLookupOnly?: boolean;
    readonly expandUsesExistingBank?: boolean;
    readonly hitReturnsControl2?: boolean;
  };
  readonly database: {
    readonly nullExportPolicy: 'sentinel' | 'reject-unwritten' | null;
    readonly nullImportPolicy?: 'reject-unwritten';
    readonly rawHeapAllocationFailureReturnsZero: boolean;
    readonly [key: string]: unknown;
  };
  readonly sound: NativeABISound;
  readonly language: {
    readonly storage: 'bytes' | 'text' | null;
    readonly singleTable: boolean | null;
    readonly fixedFilename?: string | null;
    readonly resetOnReload: boolean | null;
    readonly archiveFallback: boolean | null;
    readonly switchWindowProtocol: boolean | null;
    readonly dynamicMenus: boolean | null;
  };
  readonly plugins: {
    readonly emoteDriver: 'native' | 'placeholder' | null;
    readonly requiredRenderer: boolean | null;
    readonly emoteProgramHeaderTokens?: 2 | 3;
  };
  readonly capabilities: NativeABICapabilities;
  readonly startup: NativeABIStartup;
  readonly fes: NativeABIFES;
  readonly graphics: NativeABIGraphics;
  readonly floatingPoint: NativeABIFloatingPoint;
  readonly nameTable: {
    readonly fixedPairs: boolean;
    readonly legacyFieldBytes?: number;
    readonly pairByteLimit?: number;
  };
  readonly messages: NativeABIMessages;
  readonly layouts: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly input?: NativeABIInput;
  readonly fileIO?: NativeABIFileIO;
  readonly displayLog?: Readonly<Record<string, unknown>>;
  readonly dictionary?: Readonly<Record<string, unknown>>;
  readonly calendar?: Readonly<Record<string, unknown>>;
  readonly movie?: Readonly<Record<string, unknown>>;
  readonly rectangles?: Readonly<Record<string, unknown>>;
  readonly resources?: Readonly<Record<string, unknown>>;
  readonly registry?: Readonly<Record<string, unknown>>;
  readonly moduleVersion?: Readonly<Record<string, unknown>>;
  readonly task?: Readonly<Record<string, unknown>>;
  readonly gallery?: Readonly<Record<string, unknown>>;
  readonly variableBank?: Readonly<Record<string, unknown>>;
  readonly unreviewed?: Readonly<Record<string, string>>;
  readonly memory?: Readonly<Record<string, unknown>>;
  readonly preload?: Readonly<Record<string, unknown>>;
}

export interface NativeABIRegistration extends NativeABISharedFields {
  readonly tables: NativeTableRegistrations;
}

export interface NativeABI extends NativeABISharedFields {
  readonly tables: NativeResolvedTables;
}

export interface NativeABIRegistry {
  readonly 'amakano-engine-2.6.1.73': NativeABI;
  readonly 'sdk-4.01-engine-2.6.1.74': NativeABI;
  readonly 'amakano-ss-plus-engine-2.6.1.74': NativeABI;
  readonly 'nekopara-vol3-engine-2.6.1.76': NativeABI;
  readonly 'island-engine-2.6.1.80': NativeABI;
  readonly 'amakano2-engine-2.6.1.90': NativeABI;
  readonly 'witchgarden-engine-2.6.1.92': NativeABI;
  readonly 'amakano2-plus-engine-2.6.1.92': NativeABI;
  readonly 'rebellions-jp-engine-2.6.1.63': NativeABI;
  readonly 'bokutomo-engine-2.6.1.67': NativeABI;
  readonly 'harukaze-engine-2.6.1.68': NativeABI;
  readonly 'grisaia3-jp-engine-2.6.1.58': NativeABI;
  readonly 'futsuuno-engine-2.6.1.39': NativeABI;
  readonly 'grisaia2-jp-engine-2.6.1.37': NativeABI;
  readonly 'grisaia-jp-engine-2.6.1.23': NativeABI;
  readonly 'utatemeguri-engine-2.5.3.19': NativeABI;
  readonly [profile: string]: NativeABI | undefined;
}

export interface RuntimeNativeAnchorFeatures {
  readonly string8: boolean;
  readonly freeType: boolean;
  readonly m2Plane: boolean;
  readonly redirectHeads: boolean;
  readonly soundConfigEx?: boolean;
  readonly viewport?: boolean;
  readonly tips?: boolean;
  readonly effekseer?: boolean;
}

export interface RuntimeNativeAnchors {
  readonly mainCount: number;
  readonly genericCount?: number;
  readonly blockSizes: readonly number[];
  readonly systemVoiceRows: number | null;
  readonly systemVoiceQueryWordIndex: number | null;
  readonly features: RuntimeNativeAnchorFeatures;
  readonly soundFirst: number | null;
  readonly drawEnable: number | null;
  readonly particleTaskMessageStart: number | null;
  readonly controlFirst: number | null;
  readonly scriptNotifications: Readonly<Record<number, number>> | null;
  readonly observedScriptNotifications?: Readonly<Record<number, number | null>>;
  readonly textCp932First: number | null;
  readonly screenMosaicFirst: number | null;
  readonly rootStart?: number | null;
  readonly tilePlaneCommand?: number | null;
  readonly movieInputQuery?: number | null;
  readonly movieInputGate?: number | null;
  readonly hasLegacyMain2?: boolean;
  readonly hasLegacyAnm?: boolean;
  readonly main98ControlCode?: number | null;
  readonly hasView3d?: boolean;
  readonly view3dBase?: number | null;
  readonly hasChangeWP?: boolean;
  readonly configFormat?: 'xml' | 'ini' | null;
  readonly legacy23DisplayLogLimitSlot?: number | null;
  readonly earlyTextTaskKind47?: boolean;
  readonly hasUtf8FromCP932At1063: boolean;
  readonly textToSpeech?: boolean;
  readonly midEmote?: {
    readonly driver: boolean;
    readonly emoteProgramHeaderTokens?: 2 | 3;
    readonly extraCommonHeads?: readonly string[];
    readonly soundLevels?: boolean;
    readonly mainSlots: readonly number[];
    readonly voiceSelector: boolean;
    readonly pathIndex: boolean;
    readonly soundQueries: boolean;
    readonly soundQuerySlots?: readonly number[];
    readonly soundEffectiveVolumeSlots?: readonly number[];
    readonly soundFilenameIdentities?: boolean;
    readonly headerCGLists?: boolean;
    readonly modernHistoryRecords?: boolean;
    readonly scriptReplacements?: boolean;
    readonly sceneCheckpoints?: boolean;
    readonly sceneCheckpointsTwoArgs?: boolean;
    readonly canonicalHistory?: boolean;
    readonly canonicalScenePaths?: boolean;
    readonly canonicalScenePathSlots?: readonly number[];
    readonly screenEffectExtraBase?: number;
    readonly planeEffect?: boolean;
    readonly globalFileRemoveFile?: boolean;
    readonly reservedMainSlots?: readonly number[];
    readonly soundKeyQueries?: readonly number[];
    readonly history: boolean;
    readonly activeFes: boolean;
  } | null;
  readonly wrapperEvidence?: {
    readonly globalFileGrowthBytes?: number;
    readonly compositeWideBase?: boolean;
    readonly bitmapBlurPreservesBase?: boolean;
    readonly cp932RemainingIsComplete?: boolean;
    readonly drawRasterGate: {
      readonly rawMessage: number;
      readonly canonicalMessage: number;
      readonly contract: string;
      readonly wrapper: string;
      readonly receiver: string;
    } | null;
    readonly camera: {
      readonly reset: number;
      readonly attach: number;
      readonly detach: number;
      readonly contract: string;
    } | null;
  };
}

export interface DeriveRuntimeNativeABIInput {
  readonly engineVersion: string;
  readonly executableSha256: string;
  readonly anchors: RuntimeNativeAnchors;
}

export interface NativeABIObservationOrigin {
  readonly route: 'structural' | 'dynamic';
  readonly executableSha256: string;
  readonly name?: string;
  readonly templateProfile?: string;
  readonly anchors: RuntimeNativeAnchors | null;
  readonly structure?: { readonly mainCount: number; readonly blockSizes: readonly number[] };
}
