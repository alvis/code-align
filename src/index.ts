import type { Config } from './rule/types';

export type { Config } from './rule/types';
/**
 * Provide contextual types for a repository configuration.
 * @param config Repository settings
 * @returns The same settings for runtime validation
 */
export function defineConfig(config: Config): Config {
  return config;
}
