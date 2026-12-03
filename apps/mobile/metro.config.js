const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Keep hierarchical lookup enabled so pnpm's node_modules/.pnpm/<pkg>/node_modules resolves transitive deps
config.watchFolders = Array.from(new Set([...(config.watchFolders ?? []), monorepoRoot]));
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];
config.resolver.disableHierarchicalLookup = false;
config.resolver.unstable_enableSymlinks = true;
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules ?? {}),
  react: path.dirname(require.resolve('react/package.json', { paths: [projectRoot, monorepoRoot] })),
  'react-native': path.dirname(
    require.resolve('react-native/package.json', { paths: [projectRoot, monorepoRoot] }),
  ),
};

module.exports = config;
