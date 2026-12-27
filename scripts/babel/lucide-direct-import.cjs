'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ICONS_DIR = path.resolve(
  __dirname,
  '..',
  '..',
  'node_modules',
  'lucide-react-native',
  'dist',
  'esm',
  'icons',
);

const ICON_EXISTS_CACHE = new Map();

function toLucideKebabCase(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-zA-Z])([0-9])/g, '$1-$2')
    .toLowerCase();
}

function resolveLucideIconSubpath(importedName) {
  const kebab = toLucideKebabCase(importedName);
  let exists = ICON_EXISTS_CACHE.get(kebab);
  if (exists === undefined) {
    exists = fs.existsSync(path.join(ICONS_DIR, `${kebab}.mjs`));
    ICON_EXISTS_CACHE.set(kebab, exists);
  }
  return exists ? `lucide-react-native/icons/${kebab}` : null;
}

/**
 * Rewrites named imports from `lucide-react-native` to direct per-icon subpath
 * imports (`lucide-react-native/icons/<kebab>`) so Metro never parses the full
 * 2,199-module barrel file (~2.27 MB). Non-icon exports remain on the barrel import.
 */
module.exports = function lucideDirectImportPlugin({ types: t }) {
  return {
    name: 'lucide-direct-import',
    visitor: {
      ImportDeclaration(nodePath) {
        const node = nodePath.node;
        if (node.source.value !== 'lucide-react-native') return;
        if (node.importKind === 'type' || node.importKind === 'typeof') return;

        const directDecls = [];
        const remainingSpecs = [];

        for (const spec of node.specifiers) {
          if (
            !t.isImportSpecifier(spec) ||
            spec.importKind === 'type' ||
            spec.importKind === 'typeof'
          ) {
            remainingSpecs.push(spec);
            continue;
          }

          const importedName = t.isIdentifier(spec.imported)
            ? spec.imported.name
            : spec.imported.value;
          const subpath = resolveLucideIconSubpath(importedName);
          if (!subpath) {
            remainingSpecs.push(spec);
            continue;
          }

          directDecls.push(
            t.importDeclaration(
              [t.importDefaultSpecifier(t.identifier(spec.local.name))],
              t.stringLiteral(subpath),
            ),
          );
        }

        if (directDecls.length === 0) return;

        if (remainingSpecs.length > 0) {
          node.specifiers = remainingSpecs;
          nodePath.insertBefore(directDecls);
        } else {
          nodePath.replaceWithMultiple(directDecls);
        }
      },
    },
  };
};

module.exports.toLucideKebabCase = toLucideKebabCase;
