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
  },
  configuration: { configFile: 1, config: 3, configKey: 2, npmName: 4 },
};

export const relationsFor = (key: string): string[] =>
  Object.hasOwn(groups, key)
    ? Object.keys(groups[key as keyof typeof groups])
    : [key];
