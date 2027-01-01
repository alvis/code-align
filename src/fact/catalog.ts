// Keep the mapping in one place for provider validation and base-revision selection.
export const groups = {
  imports: { imports: 2 },
  tests: { testFile: 1 },
  syntax: {
    sourceLanguage: 2,
    calls: 2,
    constructs: 2,
    callIn: 3,
    importedCallIn: 4,
    typeUse: 2,
    declares: 3,
    implements: 3,
    assertion: 2,
    importSyntax: 2,
    moduleSpecifier: 2,
    importedCall: 3,
    staticImport: 3,
    nextImport: 2,
    repeatedImport: 2,
    importGroup: 2,
    callNext: 3,
    callContext: 3,
    parameterWrite: 2,
    returnAnnotation: 3,
    requiredParameter: 4,
    parameterSyntax: 3,
    classField: 4,
    precedes: 4,
    lowerInitial: 3,
    exportSyntax: 4,
    singleLineDoc: 2,
    jsxElement: 3,
    jsxAttribute: 3,
    catchTest: 2,
    flowCall: 3,
    beforeCall: 3,
  },
  configuration: { configFile: 1, config: 3, configKey: 2, npmName: 4 },
};

export const relationsFor = (key: string): string[] =>
  Object.hasOwn(groups, key)
    ? Object.keys(groups[key as keyof typeof groups])
    : [key];
